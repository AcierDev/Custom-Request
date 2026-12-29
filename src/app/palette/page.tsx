"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { motion } from "framer-motion";
import { PaletteLoadConfirmDialog } from "@/components/PaletteLoadConfirmDialog";
import { usePaletteLoadConfirm } from "@/hooks/usePaletteLoadConfirm";
import { hasPaletteChanges } from "@/lib/paletteDraft";
import { parsePaletteImport, type ImportedPalette } from "@/lib/paletteImport";
import { useCustomStore, type CustomColor } from "@/store/customStore";
import { PaintListDialog } from "./components/PaintListDialog";
import { hasSelectedPaint, preparePaintMatches, type PaintLightnessMode } from "@/lib/paintList";
import { usePaintCatalog } from "@/hooks/usePaintCatalog";
import { appPath } from "@/lib/appPaths";
import { PaletteManager } from "./components/PaletteManager";
import { PaletteList } from "./components/PaletteList";
import { ExistingPalettePicker } from "./components/ExistingPalettePicker";
import { OfficialPalettes } from "./components/OfficialPalettes";
import { ImageColorExtractor } from "./components/ImageColorExtractor";
import {
  DEFAULT_MIX_SOURCE,
  PaintMatchMixControls,
  type MixSource,
} from "./components/PaintMatchMixControls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Plus,
  Save,
  Palette,
  Check,
  BookOpen,
  FolderIcon,
  Upload,
  Loader2,
  Image as ImageIcon,
  BadgeCheck,
  Undo2,
  Redo2,
  PaintBucket,
  SlidersHorizontal,
  Hash,
  GitBranch,
  Printer,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";
import { ImportCard } from "./components/PaletteList/ImportCard";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ANY_PAINT_BRAND,
  BRAND_OPTIONS,
  type BrandOption,
  type PaintColor,
  VERIFIED_BRANDS,
  VERIFIED_PAINT_COLORS,
  LOWES_MATCHES,
  configuredPaintMixAnchors,
  MIX_BLACK_PAINT_CODE,
  MIX_WHITE_PAINT_CODE,
  purchaseLabel,
} from "@/lib/paint";
import {
  DEFAULT_PAINT_MATCH_BRAND,
  findClosestPaintMatches,
  findGroundedPaintMatches,
  paintPoolLabel,
  paintMatchPercent,
  paintSourceHexOf,
  paintSourceNameOf,
  type PaintMatch,
} from "@/lib/paintMatch";
import { findCloserPaintMix, type PaintMixRecipe } from "@/lib/paintMixOptimizer";

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🎨 BUTTON THEME                                                       ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const BTN_BASE =
  "inline-flex items-center gap-1.5 rounded-xl border font-medium transition-colors";
const BTN_PRIMARY = `${BTN_BASE} border-sky-300/20 bg-sky-200 text-slate-950 hover:bg-sky-100`;
const BTN_SECONDARY = `${BTN_BASE} border-white/15 bg-white/5 text-slate-100 hover:bg-white/10`;
const PALETTE_PAGE_BACKGROUND =
  "min-h-full w-full bg-[#0c111b] p-3 pb-8 sm:p-5 md:p-6 xl:px-8";
const STUDIO_TABS = [
  { id: "create", title: "Custom", icon: Palette },
  { id: "saved", title: "Saved", icon: FolderIcon },
  { id: "official", title: "Official", icon: BookOpen },
  { id: "extract", title: "Photo", icon: ImageIcon },
] as const;

// The palette studio stretches close to the viewport edges on desktop so
// the vertical color strips have room for their labels; only ultrawide
// monitors reach this cap.
const STUDIO_MAX_WIDTH_PX = 2400;

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🎯 PAINT MATCH                                                        ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const PRIMARY_PAINT_MATCH_INDEX = 0;
const PAINT_MATCH_COUNT_WITH_BACKUP = 2;
const PAINT_MATCH_CANDIDATE_COUNT = 12;

// Remember which studio tab the user was on so a refresh returns to it
// instead of snapping back to the "official" default.
const ACTIVE_TAB_STORAGE_KEY = "palette-active-tab";
const PALETTE_TABS = ["create", "saved", "official", "extract"] as const;
type PaletteTab = (typeof PALETTE_TABS)[number];
const isPaletteTab = (v: unknown): v is PaletteTab =>
  typeof v === "string" && (PALETTE_TABS as readonly string[]).includes(v);
// When mixing to get closer, which paints the recipe may draw from:
//  - "palette": only paints the palette itself resolves to, plus the
//    Valspar Tuxedo and Ultra White.
//  - "black-white": the nearest paint for this swatch, adjusted only with
//    those same two Valspar paints.
//  - "purchase": any nearby purchasable paint, even ones not in the
//    palette — buys the closest possible match at the cost of extra cans.
// Independent keeps today's nearest-match behavior. The other modes keep
// every swatch on the same side of its source lightness so a gradient cannot
// split into one unexpectedly lighter paint and one unexpectedly darker one.
const DEFAULT_PAINT_LIGHTNESS_MODE: PaintLightnessMode = "independent";
// Digitally-mixed palette colors (a `mix` blend of two swatches) aren't a
// can the user buys, so by default their nearest-can approximation is NOT
// offered as a "palette" mix ingredient. Opt in to let blends contribute.
const DEFAULT_USE_MIXED_COLORS = false;
// One grounding request: which color pool, whether to also compute mix
// recipes, their source, and whether blended swatches may be ingredients.
type GroundSelection = {
  brand: BrandOption;
  mix: boolean;
  mixSource: MixSource;
  useMixedColors: boolean;
  lightnessMode: PaintLightnessMode;
};
// Let React paint the grounding spinner between colors (the spectral mix
// search is heavy enough to drop a frame per color otherwise).
const YIELD_DELAY_MS = 0;
const VERIFIED_BRAND_BADGE_LABEL = "Verified";
const PAINT_MATCH_HELP_TEXT =
  "Sherwin-Williams comes first on equal matches across brands. Check flagged colors against a physical sample.";

const paintMatchKey = (match: PaintMatch) => purchaseLabel(match.paintColor);
const paintBrandPickerLabel = (brand: BrandOption) => paintPoolLabel(brand);

function VerifiedBrandBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-300/30 bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]">
      <BadgeCheck className="h-3 w-3 text-emerald-300" />
      {VERIFIED_BRAND_BADGE_LABEL}
    </span>
  );
}

function PaintBrandOptionLabel({ brand }: { brand: BrandOption }) {
  // The retailer catalog also includes verified regular SW numbers.
  const verified =
    brand === VERIFIED_PAINT_COLORS ||
    brand === LOWES_MATCHES ||
    VERIFIED_BRANDS.has(brand);
  return (
    <span className="inline-flex items-center gap-2">
      <span>{paintBrandPickerLabel(brand)}</span>
      {verified && <VerifiedBrandBadge />}
    </span>
  );
}

// Auto-save names used when "Create Palette" rescues unsaved editor work
// before clearing it: a still-open palette keeps its own name, an unnamed
// draft gets a dated default so it's findable on the Saved tab.
const NEW_PALETTE_NAME_PREFIX = "Palette";
const UNTITLED_PALETTE_NAME = "Untitled";

export default function PalettePage() {
  const {
    customPalette,
    pieceSize,
    savePalette,
    activeTab,
    setActiveTab,
    editingPaletteId,
    resetPaletteEditor,
    savedPalettes,
    undoPaletteAction,
    redoPaletteAction,
    paletteHistory,
    paletteHistoryIndex,
    setCustomPalette,
    setHistoryPaletteId,
    setEditingPaletteId,
  } = useCustomStore();

  const searchParams = useSearchParams();
  const router = useRouter();
  const { paletteToLoad, requestPaletteLoad, handleConfirm, handleCancel } =
    usePaletteLoadConfirm();
  const [isSaveDialogOpen, setIsSaveDialogOpen] = useState(false);
  const [paletteName, setPaletteName] = useState("");
  const paletteNameInputRef = useRef<HTMLInputElement>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  // "Save Palette" dialog: create a brand-new palette, or attach this
  // in-progress palette to an existing one as its next version.
  const [saveMode, setSaveMode] = useState<"new" | "existing">("new");
  const [connectTargetId, setConnectTargetId] = useState("");
  const [connectSearchQuery, setConnectSearchQuery] = useState("");
  const connectSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isSaveDialogOpen && saveMode === "existing") {
      connectSearchInputRef.current?.focus();
    }
  }, [isSaveDialogOpen, saveMode]);

  // On load, return to whichever tab the user last had open (persisted
  // per-browser). Only a genuinely fresh start — no remembered tab and no
  // work in progress — falls back to the "official" inspiration tab.
  const activeTabPersistArmed = useRef(false);
  useEffect(() => {
    if (activeTabPersistArmed.current) return;
    useCustomStore.getState().resumePaletteEditor();
    const requested = searchParams?.get("tab");
    let stored: string | null = null;
    try { stored = localStorage.getItem(ACTIVE_TAB_STORAGE_KEY); } catch {}
    if (isPaletteTab(requested)) {
      setActiveTab(requested);
      // Consume the shortcut once. Reload should follow subsequent tab changes.
      const url = new URL(window.location.href);
      url.searchParams.delete("tab");
      window.history.replaceState(window.history.state, "", url.href);
    } else if (isPaletteTab(stored)) {
      setActiveTab(stored);
    } else if (customPalette.length === 0 && !editingPaletteId) {
      setActiveTab("official");
    }
    activeTabPersistArmed.current = true;
  }, [customPalette.length, editingPaletteId, searchParams, setActiveTab]);

  useEffect(() => {
    if (!activeTabPersistArmed.current) return;
    try {
      localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, useCustomStore.getState().activeTab);
    } catch {
      // Some private browsing contexts disable storage.
    }
  }, [activeTab]);

  // Paint color grounding
  const { colors: allPaintColors, loaded: paintColorsLoaded, error: paintError, retry: retryPaint } = usePaintCatalog();
  // Match every swatch across verified brands unless the user narrows the search.
  const [groundBrand, setGroundBrand] = useState<BrandOption>(
    DEFAULT_PAINT_MATCH_BRAND
  );
  // Use the closest paint for each color by default. Auto coordinates lightness.
  const [paintLightnessMode, setPaintLightnessMode] =
    useState<PaintLightnessMode>(DEFAULT_PAINT_LIGHTNESS_MODE);
  // Default off: just buy the single nearest can. When on, also compute a
  // 2–3 paint mix recipe that lands even closer to each source color (the
  // heavier spectral search). Off keeps grounding fast + one-can-simple.
  const DEFAULT_MIX_TO_MATCH = false;
  const [mixToMatch, setMixToMatch] = useState(DEFAULT_MIX_TO_MATCH);
  // Only meaningful when mixToMatch is on: restrict mix ingredients to the
  // palette's own paints (+ white/black) or let it buy any nearby paint.
  const [mixSource, setMixSource] = useState<MixSource>(DEFAULT_MIX_SOURCE);
  // Only meaningful in "palette" mix mode: whether digitally-mixed swatches
  // may contribute their nearest can as an ingredient. Off by default so a
  // blend (already made from its two parents) never becomes a paint to mix
  // from.
  const [useMixedColors, setUseMixedColors] = useState(
    DEFAULT_USE_MIXED_COLORS
  );
  // True while a (re-)grounding pass runs — the mix optimizer is heavy,
  // so the convert button shows a spinner and controls lock.
  const [showMatchSettings, setShowMatchSettings] = useState(false);
  const [isGrounding, setIsGrounding] = useState(false);
  // Serialize grounding passes: a selection change mid-run is parked
  // here and replayed when the in-flight pass finishes, so the last
  // selection always wins without overlapping setState races.
  const groundingInFlightRef = useRef(false);
  const pendingGroundRef = useRef<GroundSelection | null>(null);
  // The color pool the palette is actually grounded to. Lets an
  // auto re-ground that lands on an empty pool snap the controls back, so
  // the dropdown never claims a brand the palette isn't grounded to.
  const lastGroundedSelectionRef = useRef<GroundSelection | null>(null);
  const selectedPaintCount = customPalette.filter(hasSelectedPaint).length;
  const isPalettePaintConverted = selectedPaintCount > 0 && selectedPaintCount === customPalette.length;

  // Ground every palette color to the chosen brand pool. Idempotent:
  // always works from each color's source hex, so it can be re-run when
  // the color pool changes. Reads the live palette from the store so the
  // selection-change effect never grounds a stale copy.
  const runGrounding = async (selection: GroundSelection) => {
    const {
      brand,
      mix,
      mixSource: mixSrc,
      useMixedColors: useMixed,
      lightnessMode,
    } = selection;
    // A pass is already running — park this request and let the running
    // pass replay it when it finishes, so the last selection wins.
    if (groundingInFlightRef.current) {
      pendingGroundRef.current = selection;
      return;
    }

    const palette = useCustomStore.getState().customPalette;
    if (palette.length === 0) {
      toast.error("Palette is empty");
      return;
    }
    if (!paintColorsLoaded || allPaintColors.length === 0) {
      toast.error("Paint colors not loaded yet. Please wait a moment.");
      return;
    }

    const { paintLabs, fallbackPaintLabs, resolvedLightnessMode } =
      preparePaintMatches(allPaintColors, brand, lightnessMode, palette);
    if (!paintLabs.length) {
      toast.error(
        `No purchasable ${paintPoolLabel(brand)} colors yet. Try "All colors".`,
      );
      // If the palette is already grounded, snap the controls back to the
      // brand it's actually grounded to so the dropdown doesn't lie.
      const lastGood = lastGroundedSelectionRef.current;
      if (lastGood && lastGood.brand !== brand) {
        setGroundBrand(lastGood.brand);
      }
      return;
    }

    groundingInFlightRef.current = true;
    setIsGrounding(true);
    try {
      const mixAnchors = mix ? configuredPaintMixAnchors(allPaintColors) : [];

      // "Palette only" mix mode: the real paints the whole palette resolves
      // to (each color's single nearest can), deduped. These are the only
      // ingredients a recipe may draw from — so mixing never asks the user
      // to buy another color — plus the two Valspar mixing paints,
      // which stay available no matter what.
      //
      // Skip digitally-mixed colors (a `mix` blend of two other swatches)
      // unless the user opts in: a blend isn't a can they buy — its two
      // parents already supply the real paints — so by default its nearest-
      // can approximation isn't offered as an ingredient for mixing others.
      const palettePaintPool: PaintColor[] = [];
      if (mix && mixSrc === "palette") {
        const seenPalettePaint = new Set<string>();
        for (const customColor of palette) {
          if (customColor.mix && !useMixed) continue;
          const nearest = findClosestPaintMatches(
            paintSourceHexOf(customColor),
            paintLabs,
            PAINT_MATCH_COUNT_WITH_BACKUP,
            resolvedLightnessMode,
            paintSourceNameOf(customColor)
          )[PRIMARY_PAINT_MATCH_INDEX];
          if (!nearest) continue;
          const key = paintMatchKey(nearest);
          if (seenPalettePaint.has(key)) continue;
          seenPalettePaint.add(key);
          palettePaintPool.push(nearest.paintColor);
        }
      }

      const groundedColors: CustomColor[] = [];
      for (const customColor of palette) {
        const sourceHex = paintSourceHexOf(customColor);
        const matchSelection = findGroundedPaintMatches(
          customColor,
          paintLabs,
          fallbackPaintLabs,
          brand,
          PAINT_MATCH_CANDIDATE_COUNT,
          resolvedLightnessMode,
        );
        // Ground to the nearest paint allowed by the shared lightness rule.
        // Independent mode keeps the original smallest-ΔE behavior.
        const { matches, primaryMatch, backupMatch, hasBetterAlternative } =
          matchSelection;
        if (!primaryMatch) {
          groundedColors.push(customColor);
          continue;
        }

        // The closest ACHIEVABLE color: a 2–3 paint recipe (in integer
        // parts) that lands nearer the source than the single can. Only
        // computed when the user opts into mixing; otherwise we just buy
        // the nearest can. Kept only when it beats a single component.
        let paintMixRecipe: PaintMixRecipe | undefined;
        if (mix) {
          // "palette" mode mixes only from paints the palette already uses;
          // "black-white" starts with this swatch's nearest paint and may
          // adjust it only with Tuxedo or Ultra White; "purchase" mode
          // is free to buy any nearby paint.
          const mixCandidates = mixSrc === "palette" ? palettePaintPool
            : mixSrc === "black-white" ? [primaryMatch.paintColor]
            : matches.map((match) => match.paintColor);
          paintMixRecipe = findCloserPaintMix(sourceHex, primaryMatch, mixCandidates, mixAnchors);
        }

        // Name carries the real purchase identifier — the manufacturer
        // code ("8006-8G — Tuxedo") when we have it, so it can be
        // searched/ordered at the counter, not just an ambiguous name.
        groundedColors.push({
          ...customColor,
          hex: primaryMatch.paintColor.hex,
          name: purchaseLabel(primaryMatch.paintColor),
          paintMatch: paintMatchPercent(primaryMatch.distance),
          paintMatchDeltaE: primaryMatch.distance,
          paintSourceHex: sourceHex,
          paintSourceName: paintSourceNameOf(customColor),
          paintBackup: backupMatch
            ? purchaseLabel(backupMatch.paintColor)
            : undefined,
          paintBackupMatch: backupMatch
            ? paintMatchPercent(backupMatch.distance)
            : undefined,
          paintBackupDeltaE: backupMatch?.distance,
          paintLowesWarning: hasBetterAlternative || undefined,
          paintMixRecipe,
        });
        // Yield so the spinner can paint between colors — the spectral
        // mix search is heavy enough to jank the frame otherwise.
        await new Promise((resolve) => setTimeout(resolve, YIELD_DELAY_MS));
      }

      if (useCustomStore.getState().customPalette !== palette) {
        pendingGroundRef.current = null;
        toast.info("Palette changed. Match again to include your edits.");
        return;
      }
      setCustomPalette(groundedColors);
      lastGroundedSelectionRef.current = selection;
      const where = ` (${paintPoolLabel(brand)})`;
      const lightnessNote =
        resolvedLightnessMode === "independent"
          ? ""
          : ` · preferred ${resolvedLightnessMode} paints`;
      toast.success(
        `Grounded ${groundedColors.length} colors to paint matches${where}${lightnessNote}`
      );
    } finally {
      groundingInFlightRef.current = false;
      setIsGrounding(false);
    }

    // Replay the most recent selection change that arrived mid-run.
    const pending = pendingGroundRef.current;
    if (pending) {
      pendingGroundRef.current = null;
      void runGrounding(pending);
    }
  };

  const currentGroundSelection = (): GroundSelection => ({
    brand: groundBrand,
    mix: mixToMatch,
    mixSource,
    useMixedColors,
    lightnessMode: paintLightnessMode,
  });

  const groundPalette = () => {
    void runGrounding(currentGroundSelection());
  };

  // Re-match only on an explicit option change. Opening a saved palette,
  // undoing or re-mounting the editor must preserve the chosen paint codes.
  const changeGroundSelection = (changes: Partial<GroundSelection>) => {
    const next = { ...currentGroundSelection(), ...changes };
    setGroundBrand(next.brand);
    setPaintLightnessMode(next.lightnessMode);
    setMixToMatch(next.mix);
    setMixSource(next.mixSource);
    setUseMixedColors(next.useMixedColors);
    if (isPalettePaintConverted) void runGrounding(next);
  };

  const convertPaintPaletteToHex = () => {
    const restoredColors = customPalette.map((color) => {
      const {
        name: _paintName,
        paintMatch: _paintMatch,
        paintMatchDeltaE: _paintMatchDeltaE,
        paintBackup: _paintBackup,
        paintBackupMatch: _paintBackupMatch,
        paintBackupDeltaE: _paintBackupDeltaE,
        paintLowesWarning: _paintLowesWarning,
        paintMixRecipe: _paintMixRecipe,
        paintSourceHex,
        paintSourceName,
        ...rest
      } = color;
      void _paintName;
      void _paintMatch;
      void _paintMatchDeltaE;
      void _paintBackup;
      void _paintBackupMatch;
      void _paintBackupDeltaE;
      void _paintLowesWarning;
      void _paintMixRecipe;

      return {
        ...rest,
        hex: paintSourceHex ?? color.hex,
        ...(paintSourceName !== undefined ? { name: paintSourceName } : {}),
      };
    });

    setCustomPalette(restoredColors);
    toast.success("Converted palette back to hex");
  };

  const linkedPaletteId = searchParams?.get("id");
  const importRequest = useRef<AbortController | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [showImportDialog, setShowImportDialog] = useState(false);

  // Manual import dialog (file / JSON / ID)
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const fileRequest = useRef(0);
  const [importFileName, setImportFileName] = useState("");
  const [importDialogError, setImportDialogError] = useState("");
  const [isImportLoading, setIsImportLoading] = useState(false);
  const [importById, setImportById] = useState(false);
  const [importIdValue, setImportIdValue] = useState("");

  // Use activeTab if set, otherwise default to 'official' to focus on inspiration first
  const defaultTab =
    activeTab === "create" ||
    activeTab === "saved" ||
    activeTab === "official" ||
    activeTab === "extract"
      ? activeTab
      : "official";

  const openImportedPalette = useCallback((palette: ImportedPalette) => {
    setIsImportDialogOpen(false);
    setShowImportDialog(false);
    requestPaletteLoad({ name: palette.name, type: "import" }, () => {
      useCustomStore.getState().importPalette(palette.colors, palette.pieceSize);
      setSaveMode("new");
      setConnectTargetId("");
      setImportText("");
      setImportIdValue("");
      setImportDialogError("");
      toast.success('Imported "' + palette.name + '"');
    });
  }, [requestPaletteLoad]);

  const importByPaletteId = useCallback(async (id: string, linked: boolean) => {
    importRequest.current?.abort();
    const controller = new AbortController();
    importRequest.current = controller;
    const { signal } = controller;
    if (linked) {
      setImportError(null);
      setImportLoading(true);
      setShowImportDialog(true);
    } else {
      setIsImportLoading(true);
    }
    try {
      // Even a local import may be cancelled by a route change or Strict Mode.
      await Promise.resolve();
      if (signal.aborted) return;
      let data: unknown = useCustomStore.getState().savedPalettes.find((p) => p.id === id);
      if (!data) {
        const response = await fetch(appPath("/api/palettes/" + encodeURIComponent(id)), { signal });
        if (response.status === 404) throw new Error("Palette not found. Check the ID and try again.");
        if (response.status === 403) throw new Error("This palette is not shared publicly.");
        if (!response.ok) throw new Error("Could not load this palette. Please try again.");
        data = (await response.json()).palette;
      }
      if (!signal.aborted) openImportedPalette(parsePaletteImport(data));
    } catch (error) {
      if (signal.aborted) return;
      const message = error instanceof Error ? error.message : "Could not import the palette.";
      if (linked) setImportError(message);
      else {
        setImportDialogError(message);
        toast.error(message);
      }
    } finally {
      if (!signal.aborted) {
        setIsImportLoading(false);
        setImportLoading(false);
        if (linked) router.replace("/palette", { scroll: false });
      }
    }
  }, [openImportedPalette, router]);

  useEffect(() => {
    if (linkedPaletteId) void importByPaletteId(linkedPaletteId, true);
    return () => importRequest.current?.abort();
  }, [linkedPaletteId, importByPaletteId]);

  const editingBasePalette = savedPalettes.find((p) => p.id === editingPaletteId);
  const hasUnsavedChanges = hasPaletteChanges(customPalette, pieceSize, editingBasePalette);

  // Warn before leaving/refreshing when there's an in-progress palette
  useEffect(() => {
    if (!hasUnsavedChanges) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () =>
      window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Add keyboard shortcut handlers
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // Only apply keyboard shortcuts when on the create tab
      if (activeTab !== "create" || e.defaultPrevented) return;
      if (e.target instanceof Element &&
        e.target.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;

      // Handle Ctrl+Z / Command+Z for undo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        const success = undoPaletteAction();
        if (success) {
          toast.info("Undo successful", {
            duration: 1500,
            position: "bottom-right",
          });
        }
      }

      // Handle Ctrl+Shift+Z / Command+Shift+Z for redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && e.shiftKey) {
        e.preventDefault();
        const success = redoPaletteAction();
        if (success) {
          toast.info("Redo successful", {
            duration: 1500,
            position: "bottom-right",
          });
        }
      }
    }

    // Add event listener
    window.addEventListener("keydown", handleKeyDown);

    // Clean up
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeTab, undoPaletteAction, redoPaletteAction]);

  const handleSavePalette = () => {
    if (editingPaletteId) {
      // A palette is already open: save it under its existing name as
      // the next version. Stay in the editor so the user can keep
      // iterating — saving again just stacks another version.
      const existing = savedPalettes.find((p) => p.id === editingPaletteId);
      savePalette(existing?.name ?? paletteName ?? "Untitled");

      const versionNum = (existing?.versions?.length ?? 1) + 1;
      setSaveSuccess(true);
      toast.success(`Saved "${existing?.name ?? "palette"}" as version ${versionNum}`);
      setTimeout(() => setSaveSuccess(false), 1500);
    } else if (saveMode === "existing" && connectTargetId) {
      // Attach this in-progress palette to an existing one as its next
      // version. savePalette() keys off editingPaletteId, so connecting
      // first makes the save stack a version instead of forking a new
      // palette. Stay in the editor like the normal edit flow.
      const target = savedPalettes.find((p) => p.id === connectTargetId);
      if (!target) {
        toast.error("That palette is no longer available. Choose another palette.");
        setConnectTargetId("");
        return;
      }
      setEditingPaletteId(connectTargetId);
      savePalette(target?.name ?? "Untitled");

      const versionNum = (target?.versions?.length ?? 1) + 1;
      setIsSaveDialogOpen(false);
      setSaveSuccess(true);
      toast.success(
        `Connected to "${target?.name ?? "palette"}" — saved as version ${versionNum}`
      );
      setTimeout(() => setSaveSuccess(false), 1500);
    } else {
      // Create the palette and keep it open so subsequent saves append
      // versions without making the user reload it from Saved Palettes.
      savePalette(paletteName);
      setIsSaveDialogOpen(false);
      toast.success(`Saved "${paletteName}"`);
    }
  };

  const handleConnectSearchQueryChange = (query: string) => {
    setConnectSearchQuery(query);
    setConnectTargetId("");
  };

  // "Create Palette" from the Saved tab = start a brand-new palette. Never
  // silently drop whatever is in the editor: save it first (an open palette
  // stacks a new version; an unsaved draft gets a dated auto-name), then
  // clear the editor and jump to the Custom tab with a blank canvas.
  const handleCreatePalette = () => {
    if (customPalette.length > 0 && hasUnsavedChanges) {
      const name = editingPaletteId
        ? savedPalettes.find((p) => p.id === editingPaletteId)?.name ??
          UNTITLED_PALETTE_NAME
        : `${NEW_PALETTE_NAME_PREFIX} ${new Date().toLocaleDateString()}`;
      savePalette(name);
      toast.success(`Saved "${name}" before starting a new palette`);
    }
    resetPaletteEditor();
    setActiveTab("create");
  };

  // Set initial palette name when editing
  useEffect(() => {
    if (editingPaletteId) {
      const palette = useCustomStore
        .getState()
        .savedPalettes.find((p) => p.id === editingPaletteId);
      if (palette) {
        setPaletteName(palette.name);
      }
    } else {
      // Reset palette name when not editing
      setPaletteName("");
    }
  }, [editingPaletteId]);

  // Manual import helpers (shared across tabs)
  const openImportDialog = () => {
    setIsImportDialogOpen(true);
    setImportText("");
    setImportDialogError("");
    setImportById(false);
    setImportIdValue("");
    setImportFileName("");
  };

  const parseTryColorsFormat = (text: string) => {
    try {
      const lines = text.split("\n");
      const colors: { hex: string; name: string }[] = [];

      let inPaletteDetails = false;

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;

        if (trimmedLine === "— Palette details:") {
          inPaletteDetails = true;
          continue;
        }

        if (inPaletteDetails) {
          const colorMatch = trimmedLine.match(
            /^(.+?)\s*\(#([0-9A-F]{6})\):/i
          );
          if (colorMatch) {
            const name = colorMatch[1].trim();
            const hex = `#${colorMatch[2].toUpperCase()}`;
            colors.push({ hex, name });
          }
        }
      }

      if (colors.length > 0) {
        return colors;
      }

      const fallbackColors: { hex: string; name: string }[] = [];
      for (const line of lines) {
        const trimmedLine = line.trim();
        if (trimmedLine.includes("#") && !trimmedLine.startsWith("—")) {
          const hexMatches = trimmedLine.match(/#([0-9A-F]{6})/gi);
          if (hexMatches) {
            for (const hex of hexMatches) {
              const formattedHex = hex.toUpperCase();
              if (
                !fallbackColors.some((color) => color.hex === formattedHex)
              ) {
                fallbackColors.push({
                  hex: formattedHex,
                  name: formattedHex,
                });
              }
            }
          }
        }
      }

      return fallbackColors.length > 0 ? fallbackColors : null;
    } catch (error) {
      console.error("Error parsing TryColors format:", error);
      return null;
    }
  };

  const handleImportPalette = () => {
    try {
      let data: unknown;
      try {
        data = JSON.parse(importText);
      } catch {
        if (/^[\s]*[\[{]/.test(importText)) {
          throw new Error("Invalid JSON. Check the palette file and try again.");
        }
        const colors = parseTryColorsFormat(importText);
        if (!colors) throw new Error("Enter a valid palette file, JSON or TryColors data.");
        data = { colors };
      }
      openImportedPalette(parsePaletteImport(data));
    } catch (error) {
      setImportDialogError(error instanceof Error ? error.message : "Could not import these colors.");
    }
  };

  const closeImportDialog = () => {
    fileRequest.current++;
    importRequest.current?.abort();
    setIsImportLoading(false);
    setIsImportDialogOpen(false);
  };

  const readImportFile = async (file?: File) => {
    if (!file) return;
    const request = ++fileRequest.current;
    setImportText("");
    setImportFileName("");
    setImportDialogError("");
    if (!/\.(json|palette|evpal)$/i.test(file.name)) {
      setImportDialogError("Choose a .palette, .evpal or .json file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setImportDialogError("Choose a palette file smaller than 5 MB.");
      return;
    }
    try {
      const text = await file.text();
      if (request !== fileRequest.current) return;
      if (!text.trim()) {
        setImportDialogError("This file is empty.");
        return;
      }
      setImportText(text);
      setImportFileName(file.name);
    } catch {
      if (request === fileRequest.current) setImportDialogError("Could not read this file.");
    }
  };

  const handleImportById = (id: string) => {
    if (id.trim() && !isImportLoading) void importByPaletteId(id.trim(), false);
  };

  const handleImport = () => {
    openImportDialog();
  };

  const handleUndoAction = () => {
    const success = undoPaletteAction();
    if (success) {
      toast.info("Undo successful", {
        duration: 1500,
        position: "bottom-right",
      });
    }
  };

  const handleRedoAction = () => {
    const success = redoPaletteAction();
    if (success) {
      toast.info("Redo successful", {
        duration: 1500,
        position: "bottom-right",
      });
    }
  };

  return (
    <div className={PALETTE_PAGE_BACKGROUND}>
      {paletteToLoad && (
        <PaletteLoadConfirmDialog
          isOpen
          paletteToLoad={paletteToLoad}
          onConfirm={handleConfirm}
          onClose={handleCancel}
        />
      )}
      <Dialog open={showImportDialog} onOpenChange={(open) => {
        if (!open) {
          importRequest.current?.abort();
          setShowImportDialog(false);
          if (linkedPaletteId) router.replace("/palette", { scroll: false });
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{importLoading ? "Importing palette…" : "Import failed"}</DialogTitle>
            <DialogDescription>
              {importLoading ? "Loading your shared colors…" : importError}
            </DialogDescription>
          </DialogHeader>
          {importLoading && <Loader2 className="mx-auto h-8 w-8 animate-spin text-blue-300" />}
        </DialogContent>
      </Dialog>

      <Dialog open={isImportDialogOpen} onOpenChange={(open) => {
        if (!open) closeImportDialog();
      }}>
        <DialogContent className="overscroll-contain border-white/15 bg-slate-950 text-slate-100 sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>Import palette</DialogTitle>
            <DialogDescription className="text-slate-400">
              Open a file, paste colors or enter a shared palette ID.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-1 rounded-xl bg-white/5 p-1">
            {["File or text", "Palette ID"].map((label, i) => (
              <button
                key={label}
                type="button"
                disabled={isImportLoading}
                aria-pressed={importById === (i === 1)}
                className="h-9 flex-1 rounded-lg text-sm text-slate-300 aria-pressed:bg-white/15 aria-pressed:text-white"
                onClick={() => {
                  fileRequest.current++;
                  setImportById(i === 1);
                  setImportDialogError("");
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <form className="grid min-w-0 gap-4" onSubmit={e => {
            e.preventDefault();
            if (importById) handleImportById(importIdValue);
            else if (importText.trim()) handleImportPalette();
          }}>
            {importById ? (
              <div className="space-y-2">
                <Label htmlFor="shared-palette-id">Shared palette ID</Label>
                <Input
                  id="shared-palette-id"
                  value={importIdValue}
                  disabled={isImportLoading}
                  placeholder="Enter palette ID"
                  onChange={e => {
                    setImportIdValue(e.target.value);
                    setImportDialogError("");
                  }}
                />
              </div>
            ) : (
              <>
                <label
                  className="flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-300/40 bg-sky-200/5 p-4 text-center hover:bg-sky-200/10 focus-within:ring-2 focus-within:ring-sky-200"
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => {
                    e.preventDefault();
                    void readImportFile(e.dataTransfer.files[0]);
                  }}
                >
                  <Upload className="size-5 text-sky-200" />
                  <span className="w-full truncate text-sm font-medium">
                    {importFileName || "Choose a file or drop it here"}
                  </span>
                  <span className="text-xs text-slate-400">.palette, .evpal or .json · up to 5 MB</span>
                  <input
                    aria-label="Choose palette file"
                    type="file"
                    className="sr-only"
                    accept=".json,.palette,.evpal"
                    onChange={e => {
                      void readImportFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="import-text">JSON or TryColors text</Label>
                  <textarea
                    id="import-text"
                    className="h-28 w-full rounded-lg border border-white/15 bg-white/5 p-3 font-mono text-sm focus:ring-2 focus:ring-sky-200"
                    placeholder='[{"hex":"#326579","name":"Bay"}]'
                    value={importText}
                    onChange={e => {
                      fileRequest.current++;
                      setImportText(e.target.value);
                      setImportFileName("");
                      setImportDialogError("");
                    }}
                  />
                </div>
              </>
            )}
            {importDialogError && (
              <p role="alert" className="text-sm text-rose-300">{importDialogError}</p>
            )}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={closeImportDialog}>Cancel</Button>
              <Button
                type="submit"
                className={BTN_PRIMARY}
                disabled={isImportLoading || !(importById ? importIdValue : importText).trim()}
              >
                {isImportLoading ? "Importing…" : "Import palette"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <div
        style={{ maxWidth: STUDIO_MAX_WIDTH_PX }}
        className="mx-auto flex h-full w-full min-h-0 flex-col gap-6"
      >

        {/* Main Content */}
        <Tabs
          defaultValue={defaultTab}
          className="flex min-h-0 w-full flex-1 flex-col"
          value={activeTab}
          onValueChange={(value) => {
            // The Create tab is just where the in-progress palette lives.
            // Navigating to it should always return the user to their work
            // intact — never reset or prompt on tab navigation.
            setActiveTab(value as "create" | "saved" | "official" | "extract");
          }}
        >
          <div className="mb-4 flex flex-col gap-3 lg:mb-5 lg:flex-row lg:items-center lg:justify-between lg:gap-5">
            <div className="flex min-w-0 items-center justify-between gap-2 lg:contents">
              <h1 className="shrink-0 text-lg font-semibold tracking-tight text-white sm:text-xl">
                Color Studio
              </h1>
              <div className="flex items-center gap-2 lg:order-last">
                {activeTab !== "create" && (
                  <Button onClick={handleCreatePalette} aria-label="New palette"
                    className={`${BTN_PRIMARY} h-9 px-3 text-xs sm:text-sm`}>
                    <Plus aria-hidden className="size-4" />
                    <span>New<span className="hidden sm:inline"> palette</span></span>
                  </Button>
                )}
                <Button onClick={handleImport} aria-label="Import palette"
                  className={`${BTN_SECONDARY} h-9 px-3 text-xs sm:text-sm`}>
                  <Upload aria-hidden className="size-4" />
                  Import
                </Button>
              </div>
            </div>
            <TabsList aria-label="Color Studio" className="grid h-11 w-full grid-cols-4 rounded-xl border border-white/10 bg-white/[.035] p-1 lg:mr-auto lg:max-w-[29rem]">
              {STUDIO_TABS.map(({id, title, icon: Icon}) => (
                <TabsTrigger key={id} value={id}
                  className="h-full gap-2 rounded-lg px-1 text-[13px] text-slate-300 hover:text-white data-[state=active]:bg-slate-700 data-[state=active]:text-white sm:text-sm">
                  <Icon aria-hidden className="hidden size-4 sm:block" />
                  {title}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="create" className={customPalette.length
            ? "mt-0 min-h-0 flex-1 pb-[calc(6.5rem+env(safe-area-inset-bottom))]"
            : "mt-0 min-h-0 flex-1"}>
            {customPalette.length > 0 && (
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="mb-3 rounded-2xl border border-white/10 bg-[#131d2c] p-3 sm:p-4"
              >
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                  <div className="flex items-center justify-between gap-3 xl:max-w-xs">
                    <div>
                      <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <PaintBucket className="size-4 text-teal-200" /> Match to real paint
                      </h2>
                      <p className="mt-1 text-xs text-slate-300 sm:hidden">{selectedPaintCount > 0 && "Rematch with "}{paintBrandPickerLabel(groundBrand)}{mixToMatch && " · Mix"}</p>
                      <p className={`mt-1 max-w-lg text-xs leading-relaxed text-slate-400 ${paintError || showMatchSettings ? "" : "hidden sm:block"}`}>
                        {paintError ? (
                          <button type="button" className="text-amber-200" onClick={retryPaint}>
                            Couldn’t load the paint catalog. Retry
                          </button>
                        ) : mixToMatch ? (
                          <>Mixing paints are Valspar Tuxedo {MIX_BLACK_PAINT_CODE} and Ultra White {MIX_WHITE_PAINT_CODE}. Test a small batch before painting.</>
                        ) : isPalettePaintConverted ? (
                          <>The list keeps your chosen paints. Changing options or refreshing rematches the original colors.</>
                        ) : selectedPaintCount ? (
                          <>The list keeps existing paints and matches new colors with these options.</>
                        ) : PAINT_MATCH_HELP_TEXT}
                      </p>
                    </div>
                    <Button variant="ghost" size="sm" className="shrink-0 gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 text-xs sm:hidden"
                      aria-expanded={showMatchSettings} aria-controls="paint-options"
                      onClick={() => setShowMatchSettings(value => !value)}>
                      <SlidersHorizontal className="size-4" /> Options
                    </Button>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <div id="paint-options" className={`${showMatchSettings ? "grid w-full gap-2" : "hidden"} sm:contents`}>
                    <Select
                      value={groundBrand}
                      disabled={!paintColorsLoaded || isGrounding}
                      onValueChange={(value) =>
                        changeGroundSelection({ brand: value as BrandOption })
                      }
                    >
                      <SelectTrigger
                        aria-label="Paint brand or store"
                        className="h-9 w-full sm:w-auto sm:min-w-56 rounded-[10px] border-white/10 bg-gray-900/80 text-slate-200 focus:ring-blue-500 [&>span]:flex [&>span]:items-center [&>span]:gap-2 [&>span]:line-clamp-none"
                        title="Choose which paints to compare with the original colors"
                      >
                        <SelectValue
                          placeholder={paintPoolLabel(ANY_PAINT_BRAND)}
                        />
                      </SelectTrigger>
                      <SelectContent className="border-white/10 bg-gray-950 text-slate-100">
                        {BRAND_OPTIONS.map((brand) => (
                          <SelectItem
                            key={brand}
                            value={brand}
                            textValue={paintBrandPickerLabel(brand)}
                            className="focus:bg-blue-500/15 focus:text-white"
                          >
                            <PaintBrandOptionLabel brand={brand} />
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={paintLightnessMode}
                      disabled={!paintColorsLoaded || isGrounding}
                      onValueChange={(value) =>
                        changeGroundSelection({ lightnessMode: value as PaintLightnessMode })
                      }
                    >
                      <SelectTrigger
                        aria-label="How paint matches may shift in lightness"
                        className="h-9 w-full sm:w-auto sm:min-w-48 rounded-[10px] border-white/10 bg-gray-900/80 text-slate-200 focus:ring-blue-500"
                        title="Prefer a lightness direction when matching paints. If none qualify, use the closest paint."
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-white/10 bg-gray-950 text-slate-100">
                        <SelectItem value="independent">
                          Closest per color
                        </SelectItem>
                        <SelectItem value="auto">
                          Prefer one direction
                        </SelectItem>
                        <SelectItem value="lighter">
                          Prefer lighter
                        </SelectItem>
                        <SelectItem value="darker">
                          Prefer darker
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <PaintMatchMixControls
                      mixToMatch={mixToMatch}
                      mixSource={mixSource}
                      useMixedColors={useMixedColors}
                      disabled={!paintColorsLoaded || isGrounding}
                      onMixToMatchChange={(mix) => changeGroundSelection({ mix })}
                      onMixSourceChange={(mixSource) => changeGroundSelection({ mixSource })}
                      onUseMixedColorsChange={(useMixedColors) => changeGroundSelection({ useMixedColors })}
                    />
                    </div>
                    <div className="grid w-full grid-cols-2 gap-2 sm:contents [&_button]:max-sm:px-1 [&_button]:max-sm:text-xs">
                    {isGrounding ? (
                      <Button
                        className={BTN_PRIMARY}
                        disabled
                        title="Matching colors to paint…"
                      >
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Matching…
                      </Button>
                    ) : isPalettePaintConverted ? (
                      <Button
                        onClick={convertPaintPaletteToHex}
                        className={BTN_PRIMARY}
                        title="Restore the original hex colors"
                      >
                        <Hash className="w-4 h-4" />
                        Convert to hex
                      </Button>
                    ) : (
                      <Button
                        onClick={groundPalette}
                        className={BTN_PRIMARY}
                        disabled={!paintColorsLoaded}
                        title="Convert palette colors to paint matches"
                      >
                        <PaintBucket className="w-4 h-4" />
                        {selectedPaintCount ? "Rematch all" : "Convert to paint"}
                      </Button>
                    )}
                    {isPalettePaintConverted && !isGrounding && (
                      <Button className={BTN_SECONDARY} disabled={!paintColorsLoaded} onClick={groundPalette}>
                        Refresh matches
                      </Button>
                    )}
                    <PaintListDialog
                      title={paletteName.trim() || "Custom palette"}
                      palette={customPalette}
                      brand={groundBrand}
                      mode={paintLightnessMode}
                    >
                      <Button className={`${BTN_SECONDARY} ${isPalettePaintConverted ? "max-sm:col-span-2" : ""}`} disabled={!paintColorsLoaded || isGrounding}>
                        <Printer className="h-4 w-4" />
                        Paint list &amp; print
                      </Button>
                    </PaintListDialog>
                    </div>
                  </div>
                </div>
              </motion.section>
            )}

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.4 }}
            >
              <Card className="bg-gray-900 border border-white/10 rounded-2xl shadow-lg">
                <CardContent className="p-3 sm:p-5">
                  <PaletteManager />
                </CardContent>
                <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 p-3 sm:px-5">
                  <div className="flex items-center gap-2">
                    <motion.div whileTap={{ scale: 0.9 }}>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={handleUndoAction}
                        disabled={paletteHistoryIndex <= 0}
                        aria-label="Undo" title="Undo (Ctrl/⌘+Z)"
                      >
                        <Undo2 className="h-4 w-4" />
                      </Button>
                    </motion.div>
                    <motion.div whileTap={{ scale: 0.9 }}>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={handleRedoAction}
                        disabled={
                          paletteHistoryIndex >= paletteHistory.length - 1
                        }
                        aria-label="Redo" title="Redo (Ctrl/⌘+Shift+Z)"
                      >
                        <Redo2 className="h-4 w-4" />
                      </Button>
                    </motion.div>
                    <span className="text-xs text-slate-400 ml-1 hidden sm:inline-block">
                      Undo Ctrl/⌘+Z · Redo Ctrl/⌘+Shift+Z
                    </span>
                  </div>
                  {editingPaletteId ? (
                    <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                      <span className="text-sm text-slate-400 tabular-nums">
                        {customPalette.length}{" "}
                        {customPalette.length === 1 ? "color" : "colors"}
                      </span>
                      {saveSuccess && (
                        <motion.div
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          className="text-green-600 dark:text-green-400 flex items-center gap-1"
                        >
                          <Check className="h-4 w-4" />
                          <span>New version saved!</span>
                        </motion.div>
                      )}
                      {editingPaletteId && (
                        <Button
                          className={BTN_SECONDARY}
                          onClick={() =>
                            setHistoryPaletteId(editingPaletteId)
                          }
                        >
                          <GitBranch className="mr-2 h-4 w-4" />
                          Version History
                        </Button>
                      )}
                      <Button
                        className={BTN_PRIMARY}
                        disabled={
                          customPalette.length === 0 ||
                          saveSuccess ||
                          !hasUnsavedChanges
                        }
                        onClick={handleSavePalette}
                        title={
                          !hasUnsavedChanges
                            ? "No changes to save since the last version"
                            : undefined
                        }
                      >
                        <Save className="mr-2 h-4 w-4" />
                        Save Version
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                      <span className="text-sm text-slate-400 tabular-nums">
                        {customPalette.length}{" "}
                        {customPalette.length === 1 ? "color" : "colors"}
                      </span>
                      <Dialog
                        open={isSaveDialogOpen}
                        onOpenChange={(open) => {
                          setIsSaveDialogOpen(open);
                          if (open) {
                            // Always start on "new"; the user explicitly
                            // opts in to connecting to an existing palette.
                            setSaveMode("new");
                            setConnectTargetId("");
                            setConnectSearchQuery("");
                          }
                        }}
                      >
                        <DialogTrigger asChild>
                        <Button
                          className={BTN_PRIMARY}
                          disabled={customPalette.length === 0}
                        >
                          <Save className="mr-2 h-4 w-4" />
                          Save Palette
                        </Button>
                      </DialogTrigger>
                      <DialogContent
                        className="sm:max-w-md"
                        onOpenAutoFocus={(event) => {
                          event.preventDefault();
                          paletteNameInputRef.current?.focus();
                        }}
                      >
                        <DialogHeader>
                          <DialogTitle>Save Palette</DialogTitle>
                          <DialogDescription>
                            Save as a new palette, or connect it to an
                            existing one as its next version.
                          </DialogDescription>
                        </DialogHeader>
                        <div className="grid gap-4 py-4">
                          {/* Mode toggle */}
                          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-800/60 p-1">
                            <button
                              type="button"
                              onClick={() => setSaveMode("new")}
                              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                                saveMode === "new"
                                  ? "bg-blue-600 text-white"
                                  : "text-slate-300 hover:text-white"
                              }`}
                            >
                              New palette
                            </button>
                            <button
                              type="button"
                              onClick={() => setSaveMode("existing")}
                              disabled={savedPalettes.length === 0}
                              title={
                                savedPalettes.length === 0
                                  ? "You have no saved palettes yet"
                                  : undefined
                              }
                              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                saveMode === "existing"
                                  ? "bg-blue-600 text-white"
                                  : "text-slate-300 hover:text-white"
                              }`}
                            >
                              Add to existing
                            </button>
                          </div>

                          {saveMode === "new" ? (
                            <div className="space-y-2">
                              <Label htmlFor="palette-name">
                                Palette Name
                              </Label>
                              <Input
                                ref={paletteNameInputRef}
                                id="palette-name"
                                placeholder="My Awesome Palette"
                                value={paletteName}
                                onChange={(e) =>
                                  setPaletteName(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (
                                    e.key === "Enter" &&
                                    paletteName.trim()
                                  ) {
                                    e.preventDefault();
                                    handleSavePalette();
                                  }
                                }}
                              />
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <ExistingPalettePicker
                                palettes={savedPalettes}
                                query={connectSearchQuery}
                                selectedId={connectTargetId}
                                searchInputRef={connectSearchInputRef}
                                onQueryChange={
                                  handleConnectSearchQueryChange
                                }
                                onSelect={setConnectTargetId}
                              />
                              <p className="text-xs text-slate-400">
                                Saves these colors as the next version of
                                the chosen palette.
                              </p>
                            </div>
                          )}

                          <div className="flex h-8 w-full rounded-md overflow-hidden">
                            {customPalette.map((color, index) => (
                              <div
                                key={color.id || `${color.hex}-${index}`}
                                className="flex-1 h-full"
                                style={{ backgroundColor: color.hex }}
                                title={color.name || color.hex}
                              />
                            ))}
                          </div>
                        </div>
                        <DialogFooter>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setIsSaveDialogOpen(false)}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            className={BTN_PRIMARY}
                            onClick={handleSavePalette}
                            disabled={
                              saveMode === "new"
                                ? !paletteName.trim()
                                : !connectTargetId
                            }
                          >
                            {saveMode === "new"
                              ? "Save Palette"
                              : "Save as New Version"}
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                      </Dialog>
                    </div>
                  )}
                </CardFooter>
              </Card>
            </motion.div>
          </TabsContent>

          <TabsContent value="extract" className="mt-0 min-h-0 flex-1">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.4 }}
            >
              <ImageColorExtractor onOpenDesign={design =>
                requestPaletteLoad({ name: design, type: "official", design },
                  () => useCustomStore.getState().loadOfficialPalette(design))
              } />
            </motion.div>
          </TabsContent>

          <TabsContent value="saved" className="mt-0 min-h-0 flex-1">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.4 }}
            >
              {savedPalettes.length > 0 ? (
                <PaletteList />
              ) : (
                <div className="mx-auto grid max-w-3xl items-stretch gap-4 md:grid-cols-2">
                  <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[.03] px-5 py-8 text-center">
                    <FolderIcon className="size-7 text-sky-200" />
                    <h2 className="text-lg font-semibold text-white">No saved palettes yet</h2>
                    <p className="max-w-xs text-sm text-slate-300">Save your first palette to see it here and revisit earlier versions.</p>
                    <Button className={BTN_PRIMARY} onClick={() => setActiveTab("create")}>
                      {customPalette.length ? "Continue your palette" : "Start a palette"}
                    </Button>
                    <button type="button" className="rounded-lg px-3 py-2 text-sm font-medium text-sky-200 hover:bg-sky-200/10" onClick={() => setActiveTab("official")}>
                      Browse official palettes
                    </button>
                  </div>
                  <ImportCard onImport={handleImport} onIdImport={handleImportById} />
                </div>
              )}
            </motion.div>
          </TabsContent>

          <TabsContent value="official" className="mt-0 min-h-0 flex-1">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.4 }}
            >
              <OfficialPalettes />
            </motion.div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
