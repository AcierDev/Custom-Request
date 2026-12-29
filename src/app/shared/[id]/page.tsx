"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { appPath } from "@/lib/appPaths";
import { AnimatePresence, motion } from "framer-motion";
import {
  Copy,
  Check,
  Eye,
  EyeOff,
  ImageOff,
  Scan,
  X,
  Info,
} from "lucide-react";
import {
  useCustomStore,
  type ShareableState,
} from "@/store/customStore";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { copyShareLink } from "@/components/shareLink";
import { shouldToggleViewerControls } from "@/lib/viewerShortcuts";
import { GalleryArtScene } from "@/components/preview/GalleryArtScene";
import { SharedBrandPill } from "./SharedBrandPill";
import { SharedImageSaveAction } from "./SharedImageSaveAction";
import { BlenderDownloadButton } from "@/components/BlenderDownloadButton";
import {
  SharedMobilePanelActions,
  SharedMobilePanelHeader,
  type SharedMobilePanel,
} from "./SharedMobilePanelNavigation";
import { SharedViewerEditPanel } from "./SharedViewerEditPanel";
import type { TimeOfDay } from "@/components/preview/RotatableLighting";
import { DEFAULT_WALL_COLOR } from "@/components/preview/wallColors";
import { DESIGN_COLORS } from "@/typings/color-maps";
import { ItemDesigns } from "@/typings/types";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useIsPhoneLandscape } from "@/hooks/useIsPhoneLandscape";
import { useInitialRoomViewDefault } from "@/hooks/useInitialRoomViewDefault";
import { cn } from "@/lib/utils";
import { sizeToHeightInchesWidthFeetLabel } from "@/lib/size-pills";
import { decompressJsonFromUrl } from "@/lib/urlUtils";
import { ARButton } from "@/components/ARButton";
import { useFourAngleImageDownload } from "@/hooks/useFourAngleImageDownload";
import { PhotoRenderProgress } from "@/components/preview/PhotoRenderProgress";
import {
  DEFAULT_LAMP_ON,
  toggleLampAtTimeOfDay,
} from "@/components/preview/lampInteraction";
import * as Panel from "@radix-ui/react-dialog";
import { ARTWORK_OPTIONS_PANEL } from "@/components/preview/viewerGlass";
import {
  copyPaletteHex,
  createPaletteCopyHandlers,
} from "./paletteClipboard";
import { CAPTURE_TRANSPARENT } from "@/lib/captureMode";
import { useCaptureOptions, useCaptureReady } from "@/hooks/useCaptureMode";
import { fetchPreviewDesign } from "@/lib/previewImport";
import { readSpecParam } from "@/lib/previewSpecParam";


//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🔗 CONSTANTS                                                          ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

// Network requests that hang shouldn't strand the recipient on a loader.
const FETCH_TIMEOUT_MS = 10000;
const SHARED_IMAGE_EXPORT_FILENAME = "shared-art-render.png";
const SHARED_ACTIONS_CLASS = "z-40 flex items-center gap-1 sm:gap-2 [&_button]:!bg-slate-950/85 [&_button]:bg-none [&_button]:text-slate-100 [&_button:hover]:!bg-slate-800";
const SHARED_ACTION_BUTTON_CLASS =
  "rounded-full glass-surface hover:bg-gray-900/50 hover:border-white/30 transition-colors";
const SHARED_ICON_BUTTON_CLASS = "h-10 w-10 sm:h-9 sm:w-9";
const SHARED_ACTION_ICON_CLASS = "h-4 w-4 text-gray-200";
const MOBILE_CTA_PORTRAIT_CLASS =
  "fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))]";
const PHONE_LANDSCAPE_CTA_CLASS =
  "pointer-events-none fixed inset-y-0 left-[max(0.75rem,env(safe-area-inset-left))] flex w-[20vw] items-center";
const PHONE_LANDSCAPE_AR_CLASS =
  "px-2 text-[10px] leading-tight [&_svg]:hidden [&_span]:whitespace-normal";
const SHARED_EDIT_PANEL_DESKTOP_WIDTH_CLASS = "w-80";
const SHARED_MOBILE_SHEET_CONTENT_CLASS =
  "min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3 pt-2";
const PALETTE_COPY_FEEDBACK_MS = 1600;
// Only show the view count once it reads as real social proof, never
// "Viewed 1 time".
const VIEW_COUNT_THRESHOLD = 5;

type ErrorKind = "notfound" | "network" | "invalid";

interface SharedDesignData {
  title?: string | null;
  shareId: string;
  designData: ShareableState;
  createdAt: string;
  accessCount: number;
}

interface PaletteColor {
  hex: string;
  name: string;
  weight: number;
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🖼️ SHARED DESIGN PAGE                                                 ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

export default function SharedDesignPage() {
  const params = useParams();
  const shareId = params.id as string;
  const isMobile = useIsMobile();
  const isPhoneLandscape = useIsPhoneLandscape();

  const [sharedDesign, setSharedDesign] = useState<SharedDesignData | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ErrorKind | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [manualLink, setManualLink] = useState("");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ?capture=1 (see lib/captureMode.ts): no chrome, art framed tightly, so a
  // plain screenshot is a finished preview. Read once on mount.
  const captureOptions = useCaptureOptions();
  const [showUIPreference, setShowUI] = useState(true);
  const showUI = showUIPreference && !captureOptions.enabled;
  const [sheetOpen, setSheetOpen] = useState(false);
  const [resetView, setResetView] = useState(0);
  const [sheetTab, setSheetTab] = useState<SharedMobilePanel>("about");
  const [placardOpen, setPlacardOpen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const {
    isSavingImage,
    isImageCaptureReady,
    renderProgress,
    cancelRender,
    downloadImage,
    setCapture: setCaptureFourAngleImage,
    saveImage: handleSaveImage,
  } = useFourAngleImageDownload(SHARED_IMAGE_EXPORT_FILENAME);

  // Environment controls are LOCAL — never the store's persisted
  // viewSettings — so a recipient trying a wall color can't have it
  // autosaved into their own account (see autosave disable below).
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>("afternoon");
  const [lampOn, setLampOn] = useState(DEFAULT_LAMP_ON);
  const handleLampToggle = useCallback(() => {
    setLampOn((current) => toggleLampAtTimeOfDay(timeOfDay, current));
  }, [timeOfDay]);
  const [wallColor, setWallColor] = useState<string>(DEFAULT_WALL_COLOR);
  const [showRoom, setShowRoom] = useState(true);

  useInitialRoomViewDefault(setShowRoom);

  const dimensions = useCustomStore((s) => s.dimensions);
  const vertical = useCustomStore((s) => s.orientation === "vertical");
  const size = sizeToHeightInchesWidthFeetLabel(`${dimensions.width} x ${dimensions.height}`, vertical);
  const selectedDesign = useCustomStore((s) => s.selectedDesign);
  const customPalette = useCustomStore((s) => s.customPalette);
  const loadFromDatabaseData = useCustomStore((s) => s.loadFromDatabaseData);
  const setAutoSaveEnabled = useCustomStore((s) => s.setAutoSaveEnabled);

  // The gallery temporarily borrows the editor's renderer and store. Restore
  // the complete editor snapshot (including unsaved history) before allowing
  // save subscriptions to observe any changes on the next page.
  useLayoutEffect(() => {
    const previous = useCustomStore.getState();
    setAutoSaveEnabled(false);
    return () => {
      useCustomStore.setState({ ...previous, autoSaveEnabled: false });
      setAutoSaveEnabled(previous.autoSaveEnabled);
    };
  }, [setAutoSaveEnabled]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Loads the shared design — from an inline ?d= payload (no DB round-trip,
  // used on dev / for signed-out visitors) or the shared-designs API. Takes
  // the caller's AbortController + an isActive guard so an unmount or a new
  // shareId cancels the in-flight request and never writes state late (which
  // would also double-increment the view count under React StrictMode).
  const runFetch = useCallback(
    async (controller: AbortController, isActive: () => boolean) => {
      setLoading(true);
      setError(null);

      // Preview spec (?spec=...): compiled server side, nothing stored. Lets
      // /shared/preview?spec=... show a design that has no share link yet.
      const previewSpec = readSpecParam(window.location.search);
      if (previewSpec) {
        try {
          const { designData, title } = await fetchPreviewDesign(previewSpec, controller.signal);
          if (!isActive()) return;
          const shareable = designData as unknown as ShareableState;
          if (loadFromDatabaseData(shareable)) {
            setWallColor(shareable.wallColor ?? DEFAULT_WALL_COLOR);
            setSharedDesign({
              shareId,
              designData: shareable,
              title,
              createdAt: new Date().toISOString(),
              accessCount: 0,
            });
          } else {
            setError("invalid");
          }
        } catch (cause) {
          if (isActive()) setError(cause instanceof TypeError || controller.signal.aborted ||
            (cause instanceof Error && cause.name === "AbortError") ? "network" : "invalid");
        } finally {
          if (isActive()) setLoading(false);
        }
        return;
      }

      // Inline preview (?d=...): the design is packed into the URL, so render
      // it with no database round-trip. This is how the shared viewer is
      // tested on dev and viewed by signed-out visitors when there is no DB.
      // Read the param by hand — the lz-string payload can contain "+", which
      // URLSearchParams would turn into a space and corrupt (matches how
      // loadFromShareableData parses its own short links).
      const inlineData =
        typeof window !== "undefined"
          ? window.location.search.match(/[?&]d=([^&]*)/)?.[1] ?? null
          : null;
      if (inlineData) {
        try {
          const designData = JSON.parse(
            decompressJsonFromUrl(inlineData)
          ) as ShareableState;
          if (!isActive()) return;
          if (loadFromDatabaseData(designData)) {
            setWallColor(designData.wallColor ?? DEFAULT_WALL_COLOR);
            setSharedDesign({
              shareId,
              designData,
              createdAt: new Date().toISOString(),
              accessCount: 0,
            });
          } else {
            setError("notfound");
          }
        } catch {
          if (isActive()) setError("notfound");
        } finally {
          if (isActive()) setLoading(false);
        }
        return;
      }

      const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const response = await fetch(appPath(`/api/shared-designs?id=${shareId}`), {
          signal: controller.signal,
        });
        if (!isActive()) return;
        if (!response.ok) {
          setError(response.status === 404 ? "notfound" : "network");
          return;
        }
        const data: SharedDesignData = await response.json();
        if (!isActive()) return;
        if (loadFromDatabaseData(data.designData)) {
          setWallColor(data.designData.wallColor ?? DEFAULT_WALL_COLOR);
          setSharedDesign(data);
        } else {
          setError("notfound");
        }
      } catch {
        // The 10s timeout abort (still mounted → show the error) and the
        // unmount/navigation abort (isActive() false → stay silent) both
        // land here as an AbortError.
        if (isActive()) setError("network");
      } finally {
        clearTimeout(timeout);
        if (isActive()) setLoading(false);
      }
    },
    [shareId, loadFromDatabaseData]
  );

  useEffect(() => {
    if (!shareId) return;
    const controller = new AbortController();
    let active = true;
    runFetch(controller, () => active);
    return () => {
      active = false;
      controller.abort();
    };
  }, [shareId, runFetch, retryCount]);

  // Retries use the same abort and stale-response guards as the first request.
  const retry = useCallback(() => setRetryCount((count) => count + 1), []);

  // "h" toggles chrome, matching the main viewer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (shouldToggleViewerControls(e)) setShowUI((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!isMobile || !showUI) setSheetOpen(false);
  }, [isMobile, showUI]);

  // Tell a screenshotting script the art is framed and has painted (see
  // lib/captureMode.ts); the fallback flags it anyway so a script never hangs.
  const handleCaptureFramed = useCaptureReady(captureOptions.enabled, loading || error !== null);

  useEffect(() => () => {
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
  }, []);

  const handleCopyLink = useCallback(async () => {
    const url = window.location.href;
    const success = await copyShareLink(url);
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    setCopied(success);
    if (success) copyTimer.current = setTimeout(() => setCopied(false), 2000);
    else setManualLink(url);
  }, []);

  const palette = useMemo(
    () => buildPalette(selectedDesign, customPalette),
    [selectedDesign, customPalette]
  );
  const pieceName = sharedDesign?.title?.trim() || designName(selectedDesign);

  if (loading) return <LoadingState reducedMotion={reducedMotion} />;
  if (error) return <ErrorState kind={error} onRetry={retry} />;
  if (!sharedDesign) return null;

  const fadeUp = reducedMotion
    ? {}
    : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 } };

  const capturing = captureOptions.enabled;
  const pageBackground =
    capturing && captureOptions.background
      ? captureOptions.background === CAPTURE_TRANSPARENT
        ? "transparent"
        : captureOptions.background
      : undefined;

  return (
    <div
      className={cn("relative h-dvh w-full overflow-hidden select-none", capturing || showRoom ? "bg-[#b8b2a4]" : "bg-[#111827]")}
      style={pageBackground ? { backgroundColor: pageBackground } : undefined}
    >
      {/* The gallery scene — the art hung in the furnished room. */}
      <div className="fixed inset-0 z-0">
        <GalleryArtScene
          controlsVisible={showUI}
          sheetOpen={sheetOpen && isMobile}
          detailsOpen={!isMobile && placardOpen}
          resetView={resetView}
          timeOfDay={timeOfDay}
          lampOn={lampOn}
          onLampToggle={handleLampToggle}
          wallColor={capturing && captureOptions.wallColor ? captureOptions.wallColor : wallColor}
          showRoom={capturing ? captureOptions.showRoom : showRoom}
          showColorInfo={false}
          autoOrbit={!reducedMotion && !capturing && resetView === 0}
          isMobile={isMobile}
          className="w-full h-full"
          onCaptureReady={setCaptureFourAngleImage}
          tightFit={capturing}
          onCaptureFramed={handleCaptureFramed}
        />
      </div>

      {/* ── Brand lockup (top-left) ─────────────────────────────────── */}
      <AnimatePresence>
        {showUI && (
          <motion.div
            key="brand"
            {...fadeUp}
            exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.3 }}
            className={cn(
              "absolute z-40",
              sheetOpen && "invisible",
              isMobile ? "top-3 left-3" : "top-5 left-5"
            )}
          >
            <SharedBrandPill />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Viewing controls (desktop, top-right) ───────────────────── */}
      <AnimatePresence>
        {showUI && !isMobile && (
          <motion.div
            key="viewing"
            initial={reducedMotion ? undefined : { opacity: 0, y: -10 }}
            animate={reducedMotion ? undefined : { opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.3, delay: 0.05 }}
            className={cn(
              "absolute top-5 right-5 z-40 max-h-[calc(100dvh-6.5rem)] overflow-y-auto overscroll-contain rounded-[1.4rem] bg-slate-950/90 shadow-xl no-scrollbar [&_.text-slate-500]:text-slate-300",
              SHARED_EDIT_PANEL_DESKTOP_WIDTH_CLASS,
            )}
          >
            <SharedViewerEditPanel
              showRoom={showRoom}
              onShowRoomChange={setShowRoom}
              timeOfDay={timeOfDay}
              onTimeOfDayChange={setTimeOfDay}
              wallColor={wallColor}
              onWallColorChange={setWallColor}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Placard (desktop, lower-left) ───────────────────────────── */}
      <AnimatePresence>
        {showUI && !isMobile && (
          <motion.div
            key="placard"
            initial={reducedMotion ? undefined : { opacity: 0, y: 12 }}
            animate={reducedMotion ? undefined : { opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: 12 }}
            transition={{ duration: 0.35, delay: 0.1 }}
            className="absolute bottom-6 left-6 z-40 w-80"
          >
            <Placard
              name={pieceName}
              size={size}
              palette={palette}
              createdAt={sharedDesign.createdAt}
              accessCount={sharedDesign.accessCount}
              collapsible
              open={placardOpen}
              onToggle={() => setPlacardOpen((v) => !v)}
              reducedMotion={reducedMotion}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Conversion bar (bottom-center desktop / full-width mobile) ─ */}
      <AnimatePresence>
        {showUI && (
          <motion.div
            key="cta"
            initial={reducedMotion ? undefined : { opacity: 0, y: 16 }}
            animate={reducedMotion ? undefined : { opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: 16 }}
            transition={{ duration: 0.35, delay: 0.15 }}
            className={cn(
              "z-40",
              sheetOpen && "invisible",
              isMobile
                ? isPhoneLandscape
                  ? PHONE_LANDSCAPE_CTA_CLASS
                  : MOBILE_CTA_PORTRAIT_CLASS
                : "absolute bottom-6 left-1/2 -translate-x-1/2"
            )}
          >
            <CtaBar
              isMobile={isMobile}
              isPhoneLandscape={isPhoneLandscape}
              copied={copied}
              onCopy={handleCopyLink}
              onPanel={(panel) => {
                setSheetTab(panel);
                setSheetOpen(true);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Image export + Hide-UI toggle ───────────────────────────── */}
      {!capturing && (
      <div
        className={cn(
          SHARED_ACTIONS_CLASS,
          sheetOpen && "invisible",
          isMobile ? "fixed top-3 right-3" : "absolute bottom-6 right-6"
        )}
      >
        {showUI && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Fit artwork"
            title="Fit artwork"
            className={cn(SHARED_ACTION_BUTTON_CLASS, SHARED_ICON_BUTTON_CLASS)}
            onClick={() => setResetView(n => n + 1)}
          >
            <Scan className={SHARED_ACTION_ICON_CLASS} />
          </Button>
        )}
        {showUI && (
          <SharedImageSaveAction
            isMobile={isMobile}
            isSaving={isSavingImage}
            isReady={isImageCaptureReady}
            onSave={handleSaveImage}
          />
        )}
        {showUI && (
          <BlenderDownloadButton isMobile={isMobile} wallColor={wallColor} timeOfDay={timeOfDay} lampOn={lampOn} />
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setShowUI((v) => !v)}
          aria-label={showUI ? "Hide interface" : "Show interface"}
          className={cn(
            SHARED_ACTION_BUTTON_CLASS,
            SHARED_ICON_BUTTON_CLASS
          )}
        >
          {showUI ? (
            <EyeOff className={SHARED_ACTION_ICON_CLASS} />
          ) : (
            <Eye className={SHARED_ACTION_ICON_CLASS} />
          )}
        </Button>
      </div>
      )}

      {/* ── Mobile Details / Edit panel sheet ───────────────────────── */}
      <Panel.Root open={sheetOpen && isMobile} onOpenChange={setSheetOpen}>
        <Panel.Portal>
          <Panel.Overlay className="fixed inset-0 z-40 bg-transparent" />
          <Panel.Content
            aria-describedby={undefined}
            className={cn(ARTWORK_OPTIONS_PANEL, "flex flex-col border border-white/15 bg-slate-950/95 text-slate-100 backdrop-blur-xl [&_.text-slate-500]:text-slate-400")}
          >
            <Panel.Title className="sr-only">{sheetTab === "about" ? "Artwork details" : "Edit preview"}</Panel.Title>
              <SharedMobilePanelHeader
                panel={sheetTab}
                onClose={() => setSheetOpen(false)}
              />
              <div className={SHARED_MOBILE_SHEET_CONTENT_CLASS}>
                {sheetTab === "about" ? (
                  <div className="px-2 py-2">
                    <Placard
                      name={pieceName}
                      size={size}
                      palette={palette}
                      createdAt={sharedDesign.createdAt}
                      accessCount={sharedDesign.accessCount}
                      bare
                      reducedMotion={reducedMotion}
                      footerAction={
                        <button
                          type="button"
                          onClick={handleCopyLink}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-2 text-[11px] text-slate-400 transition-colors hover:bg-white/[0.05] hover:text-slate-200"
                        >
                          {copied ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
                        </button>
                      }
                    />
                  </div>
                ) : (
                  <SharedViewerEditPanel
                    showRoom={showRoom}
                    onShowRoomChange={setShowRoom}
                    timeOfDay={timeOfDay}
                    onTimeOfDayChange={setTimeOfDay}
                    wallColor={wallColor}
                    onWallColorChange={setWallColor}
                    compactHeader
                  />
                )}
              </div>
          </Panel.Content>
        </Panel.Portal>
      </Panel.Root>
      <Dialog open={!!manualLink} onOpenChange={(open) => !open && setManualLink("")}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Copy design link</DialogTitle>
          <DialogDescription>
            Automatic copying is unavailable. Select the link below and choose Copy.
          </DialogDescription>
          <input
            aria-label="Design link"
            readOnly
            value={manualLink}
            onFocus={(event) => event.currentTarget.select()}
            onClick={(event) => event.currentTarget.select()}
            className="min-w-0 w-full select-text rounded-md border border-white/20 bg-slate-950 p-3 text-base text-white"
          />
        </DialogContent>
      </Dialog>
      <PhotoRenderProgress progress={renderProgress} onCancel={cancelRender} onDownload={downloadImage} />
    </div>
  );
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🧾 PLACARD — museum wall label                                        ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

function Placard({
  name,
  size,
  palette,
  createdAt,
  accessCount,
  collapsible = false,
  open = true,
  onToggle,
  bare = false,
  reducedMotion = false,
  footerAction,
}: {
  name: string;
  size: string;
  palette: PaletteColor[];
  createdAt: string;
  accessCount: number;
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
  bare?: boolean;
  reducedMotion?: boolean;
  footerAction?: React.ReactNode;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words font-serif text-[1.35rem] leading-tight text-white">
            {name}
          </h2>
          <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
            {size}
          </p>
        </div>
        {collapsible && (
          <button
            type="button"
            onClick={onToggle}
            aria-label="Collapse details"
            className="shrink-0 rounded-full p-2 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="my-3.5 h-px bg-white/10" />

      <PaletteStory palette={palette} reducedMotion={reducedMotion} />

      <div className="mt-3.5 flex items-center justify-between gap-2 text-xs text-slate-300">
        <span>{relativeDate(createdAt)}</span>
        {footerAction ? (
          footerAction
        ) : accessCount >= VIEW_COUNT_THRESHOLD ? (
          <span>{accessCount.toLocaleString()} views</span>
        ) : null}
      </div>
    </>
  );

  if (bare) return <div>{body}</div>;

  const tile =
    "max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain rounded-2xl border border-white/15 bg-slate-950/90 p-4 shadow-2xl backdrop-blur-xl";

  if (collapsible && !open) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-label={`Artwork details for ${name}`}
        aria-expanded={false}
        className="flex max-w-full items-center gap-3 rounded-2xl border border-white/15 bg-slate-950/90 px-4 py-2.5 text-left shadow-xl backdrop-blur-xl transition-colors hover:bg-slate-800"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-white">{name}</span>
          <span className="block text-xs text-slate-300">{size}</span>
        </span>
        <span aria-hidden className="flex h-6 w-14 shrink-0 overflow-hidden rounded-md">
          {palette.map((c, i) => <span key={i} className="flex-1" style={{ backgroundColor: c.hex }} />)}
        </span>
        <Info className="size-4 shrink-0 text-slate-200" />
      </button>
    );
  }

  return <div className={tile}>{body}</div>;
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🎨 PALETTE STORY — proportional bar + named swatches                  ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

function PaletteStory({
  palette,
  reducedMotion = false,
}: {
  palette: PaletteColor[];
  reducedMotion?: boolean;
}) {
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const copyFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const handleCopyHex = useCallback(async (hex: string) => {
    const normalizedHex = hex.toUpperCase();
    const copied = await copyPaletteHex(normalizedHex, navigator.clipboard);
    if (!copied) return;

    if (copyFeedbackTimerRef.current !== null) {
      clearTimeout(copyFeedbackTimerRef.current);
    }
    setCopiedHex(normalizedHex);
    copyFeedbackTimerRef.current = setTimeout(() => {
      setCopiedHex(null);
      copyFeedbackTimerRef.current = null;
    }, PALETTE_COPY_FEEDBACK_MS);
  }, []);

  useEffect(
    () => () => {
      if (copyFeedbackTimerRef.current !== null) {
        clearTimeout(copyFeedbackTimerRef.current);
      }
    },
    [],
  );

  if (palette.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {/* Proportional color bar — each color sized by its share. */}
      <div className="flex h-7 w-full overflow-hidden rounded-md ring-1 ring-black/30">
        {palette.map((c, i) => {
          const normalizedHex = c.hex.toUpperCase();
          return (
            <motion.button
              key={`${c.hex}-${i}`}
              type="button"
              aria-label={`Copy ${c.name} ${normalizedHex}`}
              title={`${c.name} · ${normalizedHex} · Hover or click to copy`}
              {...createPaletteCopyHandlers(c.hex, handleCopyHex)}
              initial={reducedMotion ? undefined : { flexGrow: 0 }}
              animate={{ flexGrow: c.weight }}
              transition={{ duration: 0.5, delay: i * 0.04, ease: "easeOut" }}
              className="h-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white"
              style={{
                flexGrow: c.weight,
                flexBasis: 0,
                backgroundColor: c.hex,
              }}
            />
          );
        })}
      </div>

      {/* Named swatches — hover copies; click/tap is the mobile fallback. */}
      <div className="flex flex-wrap gap-1.5">
        {palette.map((c, i) => {
          const normalizedHex = c.hex.toUpperCase();
          return (
            <button
              key={`${c.hex}-chip-${i}`}
              type="button"
              aria-label={`Copy ${c.name} ${normalizedHex}`}
              title={`Hover or click to copy ${normalizedHex}`}
              {...createPaletteCopyHandlers(c.hex, handleCopyHex)}
              className="group inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 py-0.5 pl-1 pr-2 transition-colors hover:border-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <span
                className="h-3.5 w-3.5 rounded-full ring-1 ring-black/30"
                style={{ backgroundColor: c.hex }}
              />
              <span className="text-xs text-slate-200">
                {copiedHex === normalizedHex
                  ? `Copied ${normalizedHex}`
                  : c.name}
              </span>
            </button>
          );
        })}
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {copiedHex ? `Copied ${copiedHex}` : ""}
      </span>
      <p className="text-xs text-slate-300">
        {palette.length} solid hardwood tone{palette.length === 1 ? "" : "s"}
      </p>
    </div>
  );
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🚀 CTA BAR — mobile panel shortcuts / desktop sharing                 ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

function CtaBar({
  isMobile,
  isPhoneLandscape,
  copied,
  onCopy,
  onPanel,
}: {
  isMobile: boolean;
  isPhoneLandscape: boolean;
  copied: boolean;
  onCopy: () => void;
  onPanel: (panel: SharedMobilePanel) => void;
}) {
  if (isMobile) {
    return (
      <div className="pointer-events-auto flex w-full flex-col gap-2">
        <ARButton
          variant="shared"
          className={cn(
            "w-full",
            isPhoneLandscape && PHONE_LANDSCAPE_AR_CLASS,
          )}
        />
        <SharedMobilePanelActions
          layout={isPhoneLandscape ? "rail" : "row"}
          onOpen={onPanel}
        />
      </div>
    );
  }

  return (
    <div className="flex items-center rounded-full border border-white/15 bg-slate-950/90 px-2 py-1.5 shadow-xl backdrop-blur-lg">
      <ARButton variant="shared" className="h-9 px-3 text-xs" />
      <Button
        type="button"
        variant="ghost"
        onClick={onCopy}
        aria-label={copied ? "Link copied" : "Copy link"}
        className={cn(
          "h-9 gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
          copied
            ? "text-emerald-300 hover:bg-emerald-400/10 hover:text-emerald-200"
            : "text-slate-300 hover:bg-white/10 hover:text-white"
        )}
      >
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
      </Button>
    </div>
  );
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ ⏳ LOADING — preparing the gallery                                    ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

function LoadingState({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <div className="relative grid h-dvh w-full place-items-center overflow-hidden bg-[#b8b2a4]">
      {/* Warm vignette so the first paint already reads as "a room". */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(255,250,240,0.35),transparent_60%),radial-gradient(circle_at_50%_100%,rgba(0,0,0,0.28),transparent_55%)]"
      />
      <div className="absolute top-5 left-5 z-10">
        <SharedBrandPill />
      </div>
      <div className="relative z-10 flex flex-col items-center gap-3">
        <motion.span
          className="h-2.5 w-2.5 rounded-full bg-stone-700"
          animate={reducedMotion ? undefined : { opacity: [0.3, 1, 0.3] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
        />
        <p className="text-sm font-medium text-stone-700">
          Hanging the piece…
        </p>
      </div>
    </div>
  );
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ ⚠️ ERROR — gracious, conversion-positive                             ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

function ErrorState({
  kind,
  onRetry,
}: {
  kind: ErrorKind;
  onRetry: () => void;
}) {
  const notFound = kind === "notfound";
  const invalid = kind === "invalid";
  return (
    <div className="relative grid h-dvh w-full place-items-center overflow-hidden bg-[#b8b2a4] px-4">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(255,250,240,0.3),transparent_60%),radial-gradient(circle_at_50%_100%,rgba(0,0,0,0.3),transparent_55%)]"
      />
      <div className="absolute top-5 left-5 z-10">
        <SharedBrandPill />
      </div>
      <div className="relative z-10 w-full max-w-sm rounded-2xl border border-white/10 bg-[rgba(22,19,16,0.72)] p-6 text-center shadow-2xl backdrop-blur-md">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-white/5 ring-1 ring-white/10">
          <ImageOff className="h-6 w-6 text-slate-300" />
        </div>
        <h1 className="font-serif text-xl text-white">
          {invalid ? "Incomplete preview link" : notFound ? "This piece isn't available" : "We couldn't load this piece"}
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          {invalid
            ? "This link is missing valid design details. Ask the sender for a new link."
            : notFound
            ? "The shared link may have expired or been removed."
            : "Check your connection and try again."}
        </p>
        {kind === "network" && (
          <div className="mt-6 flex flex-col gap-2.5">
            <Button
              onClick={onRetry}
              className="bg-white/10 text-white hover:bg-white/15"
            >
              Try again
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🧮 HELPERS                                                            ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

function titleCase(value: string | undefined | null): string {
  if (!value) return "";
  return value
    .toString()
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function designName(selectedDesign: string): string {
  if (!selectedDesign || selectedDesign === ItemDesigns.Custom)
    return "Custom Piece";
  return titleCase(selectedDesign);
}

/** Build the placard palette for both custom palettes and official designs. */
function buildPalette(
  selectedDesign: string,
  customPalette: { hex: string; name?: string; extraPercent?: number }[]
): PaletteColor[] {
  if (selectedDesign === ItemDesigns.Custom && customPalette.length > 0) {
    return customPalette.map((c, i) => ({
      hex: c.hex,
      name: c.name?.trim() || `Color ${i + 1}`,
      // extraPercent skews a color's share of the piece; absent → equal.
      weight: 1 + Math.max(0, c.extraPercent ?? 0) / 100,
    }));
  }
  const map = DESIGN_COLORS[selectedDesign as ItemDesigns];
  if (map) {
    return Object.values(map).map((c) => ({
      hex: c.hex,
      name: c.name,
      weight: 1,
    }));
  }
  return [];
}

/** A friendly relative date for the provenance footer. */
function relativeDate(dateString: string): string {
  const then = new Date(dateString).getTime();
  if (Number.isNaN(then)) return "";
  const days = Math.floor((Date.now() - then) / 86_400_000);
  if (days <= 0) return "Shared today";
  if (days === 1) return "Shared yesterday";
  if (days < 30) return `Shared ${days} days ago`;
  return `Shared ${new Date(dateString).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  })}`;
}
