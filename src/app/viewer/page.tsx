"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ARTWORK_OPTIONS_PANEL } from "@/components/preview/viewerGlass";
import { ViewerDock } from "./components/ViewerDock";
import { useCustomStore, type ShareableState } from "@/store/customStore";
import { CaptureFraming, type ArtBounds } from "@/components/preview/CaptureFrame";
import { CAPTURE_DEFAULT_BACKGROUND, CAPTURE_TRANSPARENT, captureInitialDistance } from "@/lib/captureMode";
import { useCaptureOptions, useCaptureReady } from "@/hooks/useCaptureMode";
import { usePreviewSpecImport } from "@/hooks/usePreviewSpecImport";
import { Button } from "@/components/ui/button";
import {
  PaintBucket,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { shouldToggleViewerControls } from "@/lib/viewerShortcuts";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { TOUCH } from "three";
import { useSpring, animated } from "@react-spring/three";
import { ArtworkFraming } from "@/components/preview/ArtworkFraming";
import { GeometricPattern } from "@/components/preview/GeometricPattern";
import {
  RotatableLighting,
  type TimeOfDay,
} from "@/components/preview/RotatableLighting";
import {
  Room,
  evenBackWallLayout,
  roomCameraMaxDistance,
  fitWidthDistance,
  roomBounds,
  rightWindowWorldPos,
  leftLampWorldPos,
  ceilingLightWorldPos,
  ORBIT_MIN_POLAR,
  ORBIT_MAX_POLAR,
  ORBIT_MAX_AZIMUTH,
  ORBIT_FREE_MIN_POLAR,
  ORBIT_FREE_MAX_POLAR,
  ORBIT_FREE_MAX_AZIMUTH,
  WALL_COLOR,
} from "@/components/preview/Room";
import { LightingControls } from "@/components/preview/LightingControls";
import { RoomViewSwitch, ViewControls } from "@/components/preview/ViewControls";
import { Ruler3D } from "@/components/preview/Ruler3D";
import { frameAlpha } from "@/components/preview/animationUtils";
import { RESPONSIVE_ORBIT_SETTINGS } from "@/components/preview/orbitResponse";
import { OrbitPivotDrag } from "@/components/preview/OrbitPivotDrag";
import { StableOrbitControls } from "@/components/preview/StableOrbitControls";
import { getOrbitPivotWorldX } from "@/components/preview/orbitPivot";
import {
  SmoothWheelZoom,
  TOUCH_ZOOM_SPEED,
} from "@/components/preview/SmoothWheelZoom";
import {
  DEFAULT_LAMP_ON,
  toggleLampAtTimeOfDay,
} from "@/components/preview/lampInteraction";
import { cn } from "@/lib/utils";
import { SizeCard } from "@/components/cards/SizeCard";
import { DesignCard } from "@/components/cards/DesignCard";
import { ShareDialog } from "@/components/ShareDialog";
import { DraftSetControls } from "@/components/DraftSetControls";
import { EmptyPaletteWarning } from "@/components/EmptyPaletteWarning";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useInitialRoomViewDefault } from "@/hooks/useInitialRoomViewDefault";
import { PatternEditor } from "./components/PatternEditor";
import { PaletteVersionSwitcher } from "./components/PaletteVersionSwitcher";
import { WallColorPicker } from "@/components/preview/WallColorPicker";
import { PaintColorPicker } from "@/components/preview/PaintColorPicker";
import { PatternControls } from "@/components/preview/PatternControls";
import { PanelLayoutControls } from "@/components/preview/PanelLayoutControls";
import { SquareSizeControls } from "@/components/preview/SquareSizeControls";
import {
  ViewerControlDisclosure,
  ViewerControlSurface,
} from "@/components/preview/ViewerControlSurface";
import {
  FourAngleImageCapture,
} from "@/components/preview/FourAngleImageCapture";
import { useFourAngleImageDownload } from "@/hooks/useFourAngleImageDownload";
import { PhotoRenderProgress } from "@/components/preview/PhotoRenderProgress";
import { useInstalledArtwork } from "@/components/preview/useInstalledArtwork";

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🎥 ROOM COLLISION                                                     ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

const ART_CENTER_DEFAULT_X = 0;
const ART_CENTER_Y = 0;
const ART_CENTER_Z = 0;
const CAMERA_FOLLOW_EASE = 0.08;
const CAMERA_FOLLOW_SETTLE = 0.001;
// Vertical FOV of a 50 mm lens on full frame (24 mm sensor height): 2·atan(12/50).
const CAMERA_FOV = 27;
const CAMERA_ZOOM = 1;
const ART_SCENE_UNITS_PER_SQUARE = 0.5;

// Touch gesture map: one finger orbits, two fingers pinch-zoom (dolly). Pan is
// disabled (enablePan={false}) so the two-finger gesture only moves the camera
// in/out — it does NOT resize the art (size is still changed via the Size
// badge). (Desktop wheel/trackpad zoom is a wheel event, not a touch.)
const TOUCH_GESTURES = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN } as const;
// Breathing room left around the full-width reference piece when fitting
// it to the viewport WIDTH. On a narrow (portrait) phone the room's
// floor/ceiling zoom cap leaves a wide piece overflowing the sides, so
// the zoom-out limit is extended to whatever distance frames the whole
// piece with this much margin. Wide screens already fit it, so they're
// unaffected. See fitWidthDistance() in Room.tsx.
const ZOOM_FIT_WIDTH_MARGIN = 1.12;

// Pieces 24 squares WIDE or smaller don't fill the back wall, so the
// art (with its flanking plant & lamp) spreads evenly between the
// bookshelf and the right wall. The 24→14 ramp still drives the
// bookshelf fade-in.
const ART_RIGHT_SHIFT_W_HI = 24; // squares wide — even layout at/below
const ART_RIGHT_SHIFT_W_LO = 14; // narrowest size — full bookshelf

// The bookshelf shows for every piece 24 wide or smaller, but it must
// never render smaller than it does for a 16-wide ("16x10") piece — a
// tiny shelf looked wrong. Its fade ramp is therefore floored at the
// ramp value for 16 wide.
const BOOKCASE_MIN_REF_W = 16; // floor the bookshelf at this width's size

// The room, its furnishings and the camera limits are sized off a
// FIXED reference panel — the largest offered size (40 x 16 squares) —
// not the live art dimensions. Changing the art size then only resizes
// the art itself; the room, furniture and camera framing stay put. The
// reference is the max size so the largest art never overflows the
// room. Scene units are dimensions * 0.5 (see GeometricPattern).
const ROOM_REF_WIDTH = 40 * 0.5;
const ROOM_REF_HEIGHT = 16 * 0.5;

// On a size change the art shrinks away over this long. Only once it's
// fully shrunk does the room (bookshelf, plant, lamp) slide to its new
// layout; the art then grows back in once everything has settled.
const ART_SHRINK_MS = 170;
const ART_ENTER_DELAY_MS = 650;

// Keep the camera this far inside every surface it could intersect.
// A fixed buffer (not a percentage of distance), so the reachable zoom
// doesn't shrink with distance.
const ROOM_COLLISION_INSET = 0.7;
// The smooth `maxDistance` feed handles normal limiting. The hard
// position clamp is a safety net for *fast* sweeps only: it engages
// just when the camera overshoots the boundary by more than this many
// units in a single frame. Keeping a slack here means a normal orbit
// resting at the limit isn't yanked every frame (which pulses the
// distance and feels laggy) — only a genuine fast overshoot is caught.
const ROOM_COLLISION_HARD_CLAMP_SLACK = 0.6;
const ROOM_COLLISION_MIN_OFFSET = 1e-4;
const ROOM_COLLISION_MIN_DISTANCE = 1.2;

//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🎯 ART CAMERA FOLLOW                                                  ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝

function ArtCameraFollow({
  target,
  artWidth,
  pivotRatioRef,
}: {
  target: [number, number, number];
  artWidth: number;
  pivotRatioRef: { current: number };
}) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useThree((s) => s.controls) as
    | {
        target: { x: number; y: number; z: number };
        update?: () => void;
      }
    | null;

  useEffect(() => {
    invalidate();
  }, [artWidth, invalidate, target]);

  useFrame((_, delta) => {
    if (!controls) return;

    const [artCenterX, targetY, targetZ] = target;
    const targetX = getOrbitPivotWorldX(
      artCenterX,
      artWidth,
      pivotRatioRef.current
    );
    const diffX = targetX - controls.target.x;
    const diffY = targetY - controls.target.y;
    const diffZ = targetZ - controls.target.z;
    const distance = Math.hypot(diffX, diffY, diffZ);

    if (distance < CAMERA_FOLLOW_SETTLE) {
      if (distance === 0) return;
      controls.target.x = targetX;
      controls.target.y = targetY;
      controls.target.z = targetZ;
      camera.position.x += diffX;
      camera.position.y += diffY;
      camera.position.z += diffZ;
      controls.update?.();
      invalidate();
      return;
    }

    const alpha = frameAlpha(CAMERA_FOLLOW_EASE, delta);
    const moveX = diffX * alpha;
    const moveY = diffY * alpha;
    const moveZ = diffZ * alpha;

    controls.target.x += moveX;
    controls.target.y += moveY;
    controls.target.z += moveZ;
    camera.position.x += moveX;
    camera.position.y += moveY;
    camera.position.z += moveZ;
    controls.update?.();
    invalidate();
  });

  return null;
}

/**
 * Per-frame dolly limiter. Instead of letting OrbitControls pull past a
 * surface and snapping the camera back (which pops it forward), this
 * feeds OrbitControls a live maxDistance equal to the distance at which
 * the current view direction would first reach the ceiling, floor or a
 * side wall. The camera simply can't be dollied past it.
 */
function RoomCollision({
  bounds,
  fallbackMax,
  minimumRange,
  fitWidth,
  fitMargin,
}: {
  bounds: { wallHalfX: number; floorY: number; ceilingY: number };
  fallbackMax: number;
  minimumRange: { current: number };
  fitWidth: number;
  fitMargin: number;
}) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as
    | {
        target: { x: number; y: number; z: number };
        maxDistance: number;
      }
    | null;
  const lastSample = useRef({
    camX: NaN,
    camY: NaN,
    camZ: NaN,
    targetX: NaN,
    targetY: NaN,
    targetZ: NaN,
    effectiveMax: NaN,
    wallHalfX: NaN,
    floorY: NaN,
    ceilingY: NaN,
  });

  useFrame(() => {
    if (!controls) return;
    // Narrow (portrait) screens get a larger straight-back cap so the
    // full-width piece still fits horizontally — recomputed live off the
    // camera's current aspect so it tracks device rotation / resize.
    const persp = camera as {
      isPerspectiveCamera?: boolean;
      aspect?: number;
      fov?: number;
    };
    const aspect = persp.isPerspectiveCamera ? persp.aspect ?? 1.6 : 1.6;
    const fov = persp.isPerspectiveCamera ? persp.fov ?? CAMERA_FOV : CAMERA_FOV;
    const effectiveMax = Math.max(
      fallbackMax,
      minimumRange.current,
      fitWidthDistance(fitWidth, fov, aspect, fitMargin)
    );
    const t = controls.target;
    const sample = lastSample.current;
    if (
      sample.camX === camera.position.x &&
      sample.camY === camera.position.y &&
      sample.camZ === camera.position.z &&
      sample.targetX === t.x &&
      sample.targetY === t.y &&
      sample.targetZ === t.z &&
      sample.effectiveMax === effectiveMax &&
      sample.wallHalfX === bounds.wallHalfX &&
      sample.floorY === bounds.floorY &&
      sample.ceilingY === bounds.ceilingY
    ) {
      return;
    }
    sample.camX = camera.position.x;
    sample.camY = camera.position.y;
    sample.camZ = camera.position.z;
    sample.targetX = t.x;
    sample.targetY = t.y;
    sample.targetZ = t.z;
    sample.effectiveMax = effectiveMax;
    sample.wallHalfX = bounds.wallHalfX;
    sample.floorY = bounds.floorY;
    sample.ceilingY = bounds.ceilingY;

    const ox = camera.position.x - t.x;
    const oy = camera.position.y - t.y;
    const oz = camera.position.z - t.z;
    const offsetLen = Math.hypot(ox, oy, oz);
    if (offsetLen < ROOM_COLLISION_MIN_OFFSET) return;

    const maxX = bounds.wallHalfX - ROOM_COLLISION_INSET;
    const ceil = bounds.ceilingY - ROOM_COLLISION_INSET;
    const floor = bounds.floorY + ROOM_COLLISION_INSET;

    // Fraction of the offset ray (from the target outward) at which it
    // first crosses a bounding plane it is heading toward.
    let f = Infinity;
    if (ox > 0) f = Math.min(f, (maxX - t.x) / ox);
    if (ox < 0) f = Math.min(f, (-maxX - t.x) / ox);
    if (oy > 0) f = Math.min(f, (ceil - t.y) / oy);
    if (oy < 0) f = Math.min(f, (floor - t.y) / oy);

    const boundaryDist = Number.isFinite(f) ? offsetLen * f : effectiveMax;
    const allowed = Math.max(
      ROOM_COLLISION_MIN_DISTANCE,
      Math.min(effectiveMax, boundaryDist)
    );

    // Feed OrbitControls the limit for next update (prevents the dolly
    // from creeping out and avoids the forward snap on slow moves)...
    controls.maxDistance = allowed;

    // ...but a fast orbit changes the view angle by a large step in a
    // single frame, so the camera can already be well past a surface for
    // its *new* direction before OrbitControls re-clamps (maxDistance is
    // always a frame late). Only when the overshoot exceeds the slack do
    // we hard-clamp the position this same frame — small steady-state
    // variation is left to the smooth maxDistance path so it doesn't
    // pulse the distance frame-to-frame.
    if (offsetLen > allowed + ROOM_COLLISION_HARD_CLAMP_SLACK) {
      const s = allowed / offsetLen;
      camera.position.set(t.x + ox * s, t.y + oy * s, t.z + oz * s);
    }
  });

  return null;
}

export default function DesignPage() {
  const [mounted, setMounted] = useState(false);
  const isMobile = useIsMobile();
  const installed = useInstalledArtwork();
  const { width: installedArtWidth, height: installedArtHeight, grid: dimensions } = installed;
  const style = useCustomStore((s) => s.style);
  const showRuler = useCustomStore((s) => s.viewSettings.showRuler);
  const showColorInfo = useCustomStore((s) => s.viewSettings.showColorInfo);
  const showWoodGrain = useCustomStore((s) => s.viewSettings.showWoodGrain);
  const showRoom = useCustomStore((s) => s.viewSettings.showRoom);
  const showUIControls = useCustomStore((s) => s.viewSettings.showUIControls);
  const wallColor = useCustomStore((s) => s.viewSettings.wallColor);
  const setShowUIControls = useCustomStore((s) => s.setShowUIControls);
  const setInitialShowRoom = useCustomStore((s) => s.setInitialShowRoom);
  const setWallColor = useCustomStore((s) => s.setWallColor);

  useInitialRoomViewDefault(setInitialShowRoom);

  // Preview tools (docs/preview-tools.md): ?sandbox=1 (saved data untouched),
  // ?spec= (load a design), ?capture=1 (art only, camera fitted tight).
  const capture = useCaptureOptions();
  const loadFromDatabaseData = useCustomStore((s) => s.loadFromDatabaseData);
  const setShowRoomSetting = useCustomStore((s) => s.setShowRoom);
  const applyPreviewDesign = useCallback(
    (designData: Record<string, unknown>) => {
      const loaded = loadFromDatabaseData(designData as unknown as ShareableState);
      if (loaded && typeof designData.wallColor === "string") setWallColor(designData.wallColor);
      return loaded;
    },
    [loadFromDatabaseData, setWallColor],
  );
  const previewImport = usePreviewSpecImport(applyPreviewDesign);
  const handleCaptureFramed = useCaptureReady(
    capture.enabled,
    previewImport.status === "loading" || previewImport.status === "error",
  );
  useEffect(() => {
    if (!capture.enabled) return;
    if (showUIControls) setShowUIControls(false);
    if (showRoom !== capture.showRoom) setShowRoomSetting(capture.showRoom);
  }, [capture.enabled, capture.showRoom, showUIControls, showRoom, setShowUIControls, setShowRoomSetting]);

  // Custom with no palette colors and no drawn pattern no longer
  // redirects away — GeometricPattern renders every square a single
  // dark blue so the viewer is never empty.
  const currentWallColor =
    capture.enabled && capture.wallColor ? capture.wallColor : wallColor || WALL_COLOR;
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  const [mobileOptionsOpen, setMobileOptionsOpen] = useState(false);
  const [resetView, setResetView] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const changeWallColor = useCallback((color: string) => {
    setShowRoomSetting(true);
    setWallColor(color);
  }, [setShowRoomSetting, setWallColor]);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>("afternoon");
  const [lampOn, setLampOn] = useState(DEFAULT_LAMP_ON);
  const handleLampToggle = useCallback(() => {
    setLampOn((current) => toggleLampAtTimeOfDay(timeOfDay, current));
  }, [timeOfDay]);
  const {
    isSavingImage,
    isImageCaptureReady,
    renderProgress,
    cancelRender,
    downloadImage,
    setCapture: setCaptureFourAngleImage,
    saveImage: handleSaveImage,
  } = useFourAngleImageDownload();

  useEffect(() => {
    setMounted(true);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (shouldToggleViewerControls(event)) {
        setShowUIControls(!useCustomStore.getState().viewSettings.showUIControls);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [setShowUIControls]);

  useEffect(() => {
    if (!isMobile || !showUIControls) setMobileOptionsOpen(false);
    if (isMobile || !showUIControls) setEditorOpen(false);
  }, [isMobile, showUIControls]);

  // Only dim / show the "empty" hint when there is genuinely nothing to
  // preview. If a custom palette has colors (or a pattern grid exists),
  // render it at full brightness just like an official design.
  // Custom with no palette/pattern now falls back to the Coastal Dream
  // design (see GeometricPattern), so there's never a genuinely empty
  // preview to dim or warn about.
  const showEmptyCustomInfo = false;

  // Keep the camera inside the gallery room: cap how far it can pull
  // back (well within the room depth) and confine orbit to the open
  // front so it can't pass through the walls, floor or ceiling.
  // Derived from the FIXED reference panel, not the live art size, so
  // the reachable zoom / framing never shifts when the size changes.
  const sceneW = ROOM_REF_WIDTH;
  const sceneH = ROOM_REF_HEIGHT;
  // Sequenced size change. The room/furniture layout reads `roomDims`,
  // not the live store dimensions, so nothing moves until the art is
  // fully shrunk — at which point roomDims catches up and the furniture
  // slides, then the art scales back in.
  const [artIn, setArtIn] = useState(true);
  const [artVisible, setArtVisible] = useState(true);
  const [roomArt, setRoomArt] = useState(installed);
  const roomDims = roomArt.grid;
  const roomArtWidth = dimensions.width === roomDims.width && dimensions.height === roomDims.height
    ? installedArtWidth : roomArt.width;
  const firstSize = useRef(true);
  // Refer to the latest gap and panel settings at the transition boundary
  // without restarting the size animation when only spacing changes.
  const updateRoomArt = useEffectEvent(() => setRoomArt(installed));

  // How "small" the piece is: 0 at/above 20 wide, ramping to 1 at the
  // narrowest size (14 wide). Drives the rightward art slide and the
  // bookshelf fade-in that fills the freed left of the back wall.
  const smallFill = Math.min(
    1,
    Math.max(
      0,
      (ART_RIGHT_SHIFT_W_HI - roomDims.width) /
        (ART_RIGHT_SHIFT_W_HI - ART_RIGHT_SHIFT_W_LO)
    )
  );
  // World-X the art centre slides to. Pieces ≤24 wide vacate the back
  // wall, so they (with their flanking plant & lamp, set in Room) sit
  // evenly spaced between the bookshelf and the right wall; full-size
  // pieces stay centred.
  const artCenterX =
    roomDims.width <= ART_RIGHT_SHIFT_W_HI
      ? evenBackWallLayout(ROOM_REF_WIDTH).artX
      : ART_CENTER_DEFAULT_X;
  const displayArtCenterX = showRoom ? artCenterX : ART_CENTER_DEFAULT_X;
  // Bookshelf fill: visible for every piece ≤ 24 wide (so 24 gets it
  // too, even though it doesn't slide the art), but never smaller than
  // its 16-wide size.
  const bookcaseMinFill =
    (ART_RIGHT_SHIFT_W_HI - BOOKCASE_MIN_REF_W) /
    (ART_RIGHT_SHIFT_W_HI - ART_RIGHT_SHIFT_W_LO);
  const bookcaseFill =
    roomDims.width <= ART_RIGHT_SHIFT_W_HI
      ? Math.max(smallFill, bookcaseMinFill)
      : 0;
  // The art shrinks to nothing, is then fully hidden (so no tiny
  // remnant shows while the room rearranges), and finally scales back
  // in once the furniture has settled. The first render is skipped so
  // the art doesn't pop in on load.
  useEffect(() => {
    if (firstSize.current) {
      firstSize.current = false;
      return;
    }
    setArtIn(false); // spring scale 1 → 0 (visible shrink-away)
    const hide = setTimeout(() => {
      setArtVisible(false);
      updateRoomArt(); // fully shrunk → room now starts moving
    }, ART_SHRINK_MS);
    const show = setTimeout(() => {
      setArtVisible(true);
      setArtIn(true); // spring scale 0 → 1 (animate back in)
    }, ART_ENTER_DELAY_MS);
    return () => {
      clearTimeout(hide);
      clearTimeout(show);
    };
  }, [dimensions.width, dimensions.height]);
  // Plain symmetric scale (no spring bounce): shrink out, then simply
  // grow back to full size in place once the room has moved.
  const { artScale } = useSpring({
    artScale: artIn ? 1 : 0.001,
    config: { duration: ART_SHRINK_MS },
  });
  // Generous straight-back cap; the real per-angle ceiling/side-wall
  // limit is enforced live by <RoomCollision /> below.
  const maxCamDistance = useMemo(
    () => roomCameraMaxDistance(sceneW, sceneH),
    [sceneW, sceneH]
  );
  // Initial straight-back cap, widened on narrow screens so the whole
  // piece is framed on load (and zoom-out reaches it). RoomCollision
  // keeps this accurate live on resize / rotation; this is just the
  // mount value for the camera position + OrbitControls.maxDistance.
  const fitMaxDistance = useMemo(() => {
    const aspect =
      typeof window !== "undefined" && window.innerHeight > 0
        ? window.innerWidth / window.innerHeight
        : 1.6;
    return Math.max(
      maxCamDistance,
      fitWidthDistance(
        Math.max(ROOM_REF_WIDTH, installedArtWidth),
        CAMERA_FOV,
        aspect,
        ZOOM_FIT_WIDTH_MARGIN
      )
    );
  }, [installedArtWidth, maxCamDistance]);
  const camBounds = useMemo(() => roomBounds(sceneW, sceneH), [sceneW, sceneH]);
  const windowPos = useMemo(
    () => rightWindowWorldPos(ROOM_REF_WIDTH, ROOM_REF_HEIGHT),
    []
  );
  // Lamp bulb position (left of the art) so the lamp-side shadow lines
  // up with the visible floor lamp — same art width/centre the room
  // itself uses to place the lamp.
  const lampPos = useMemo(
    () =>
      leftLampWorldPos(
        ROOM_REF_WIDTH,
        ROOM_REF_HEIGHT,
        roomArtWidth,
        artCenterX
      ),
    [roomArtWidth, artCenterX]
  );
  // Ceiling-downlight position above the art so the overhead shadow drops
  // straight down the piece wherever it hangs.
  const downlightPos = useMemo(
    () => ceilingLightWorldPos(ROOM_REF_WIDTH, ROOM_REF_HEIGHT, artCenterX),
    [artCenterX]
  );
  const artCenter = useMemo<[number, number, number]>(
    () => [displayArtCenterX, ART_CENTER_Y, ART_CENTER_Z],
    [displayArtCenterX]
  );
  const captureFallbackBounds = useMemo<ArtBounds>(
    () => ({
      centerX: displayArtCenterX,
      centerY: ART_CENTER_Y,
      width: installedArtWidth,
      height: installedArtHeight,
      frontZ: ART_CENTER_Z,
    }),
    [displayArtCenterX, installedArtWidth, installedArtHeight]
  );
  const initialCameraDistance = capture.enabled
    ? captureInitialDistance({
        fitMaxDistance,
        artWidth: installedArtWidth,
        artHeight: installedArtHeight,
        fovDeg: CAMERA_FOV,
        aspect:
          typeof window !== "undefined" && window.innerHeight > 0
            ? window.innerWidth / window.innerHeight
            : 1.6,
      })
    : fitMaxDistance;
  const initialCameraTarget = useRef<[number, number, number]>(artCenter);
  const orbitPivotRatio = useRef(0);
  const minimumRange = useRef(0);

  if (!mounted) return <div role="status" className="sr-only">Preparing the 3D viewer…</div>;

  return (
    <div className="relative h-full w-full select-none">
      {/* Ambient backdrop — deep indigo/sky environment matching the
          Tuesday theme. Gives the glass panels' backdrop-blur and
          saturation something to work over so they read as glass. */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 pointer-events-none bg-[radial-gradient(circle_at_15%_15%,rgba(56,189,248,0.12),transparent_55%),radial-gradient(circle_at_85%_80%,rgba(99,102,241,0.16),transparent_55%),linear-gradient(to_bottom,rgb(2_6_23),rgb(15_23_42))]"
      />

      <h1 className="sr-only">3D artwork viewer</h1>
      {showUIControls && !isMobile && (
        <div className="fixed left-[26.5rem] top-4 z-30 rounded-2xl border border-white/15 bg-[#0b1120]/85 p-2 shadow-lg backdrop-blur-lg">
          <DraftSetControls compact={false} />
        </div>
      )}

      {/* Enhanced view controls with pattern options. Desktop keeps the
          right-side stack; mobile tucks the stack behind a small button
          so the room stays visible until the user asks for controls. */}
      {showUIControls && !isMobile && (
        <aside
          aria-label="Viewer controls"
          className={VIEWER_DOCKED_PANEL_CLASS}
        >
          <ViewerOptionsStack
            timeOfDay={timeOfDay}
            onTimeOfDayChange={setTimeOfDay}
            wallColor={currentWallColor}
            onWallColorChange={changeWallColor}
            showArtworkExtension={false}
          />
        </aside>
      )}

      {showUIControls && isMobile && (
        <Dialog.Root open={mobileOptionsOpen} onOpenChange={setMobileOptionsOpen}>
          <div className="fixed inset-x-2 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 has-[[data-state=open]]:invisible mx-auto flex w-fit max-w-[calc(100vw-1rem)] items-center gap-2 rounded-2xl border border-white/15 bg-[#0b1120]/90 p-2 shadow-xl backdrop-blur-xl">
            <div className="min-w-0 [&_button]:max-w-full"><DesignCard compact bare /></div>
            <div className="shrink-0"><SizeCard compact bare /></div>
            <Dialog.Trigger asChild>
              <Button className="h-10 shrink-0 gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-slate-950 hover:bg-slate-200">
                <SlidersHorizontal className="size-4 max-[350px]:hidden" />
                Options
              </Button>
            </Dialog.Trigger>
          </div>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-transparent" />
            <Dialog.Content
              aria-describedby={undefined}
              className={cn(VIEWER_PANEL_STYLE, ARTWORK_OPTIONS_PANEL)}
            >
              <Dialog.Title className="sr-only">Viewer options</Dialog.Title>
              <ViewerOptionsStack
                timeOfDay={timeOfDay}
                onTimeOfDayChange={setTimeOfDay}
                wallColor={currentWallColor}
                onWallColorChange={changeWallColor}
                showArtworkExtension
                mobile
              />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}

      {/* Pattern Editor on the left — a 320px desktop authoring
          overlay; hidden on mobile where it can't fit alongside the
          bottom-sheet controls. */}
      {showUIControls && !isMobile && (
        <div className="fixed left-[5.5rem] top-4 z-30 max-h-[calc(100dvh-6rem)] w-80 overflow-y-auto rounded-[1.4rem] bg-slate-950/85 shadow-lg no-scrollbar [&_.text-slate-500]:text-slate-300">
          <PatternEditor onExpandedChange={setEditorOpen} />
        </div>
      )}

      {previewImport.status === "error" && (
        <div role="alert" className="fixed left-1/2 top-4 z-[70] -translate-x-1/2 rounded-lg border border-red-400/40 bg-red-950/80 px-4 py-2 text-sm text-red-100">
          {previewImport.message}
        </div>
      )}

      {/* Main canvas — a true full-viewport fixed layer painted BEHIND
          the nav (z below the sidebar's z-30) and behind this page's
          offset content. The app layout pushes page content right by
          `lg:ml-36` and sits on a solid bg, so an in-flow canvas never
          reaches under the sidebar; making it fixed/inset-0 lets the
          room render edge-to-edge so the glass nav can blur it. */}
      <div
        className="fixed inset-0 z-0 canvas-container"
        data-art-stage
        style={
          capture.enabled
            ? {
                background:
                  capture.background === CAPTURE_TRANSPARENT
                    ? "transparent"
                    : capture.background ?? CAPTURE_DEFAULT_BACKGROUND,
              }
            : undefined
        }
      >
        <Canvas
          shadows
          frameloop="demand"
          dpr={isMobile ? [1, 1.5] : [1, 2]}
          className={cn("w-full h-full", showEmptyCustomInfo && "opacity-25")}
          camera={{
            // Load fully zoomed out and centered on the art. Later size
            // changes are eased by <ArtCameraFollow />.
            position: [
              initialCameraTarget.current[0],
              initialCameraTarget.current[1],
              initialCameraDistance,
            ],
            fov: CAMERA_FOV,
            zoom: CAMERA_ZOOM,
          }}
          onCreated={({ gl, invalidate }) => {
            const canvas = gl.domElement;
            // Without preventDefault the browser never re-acquires the
            // context after a loss (GPU hiccup / HMR), leaving the canvas
            // permanently white. Allow restore, then force a redraw.
            canvas.addEventListener(
              "webglcontextlost",
              (e) => e.preventDefault(),
              false
            );
            canvas.addEventListener(
              "webglcontextrestored",
              () => invalidate(),
              false
            );
          }}
        >
          {/* Suspense backstop: texture loads (wood-style switches) must
              never tear down the Canvas itself — that loses the WebGL
              context and leaves a permanent white screen. */}
          {/* Paint the scene clear color the same greige as the room
              walls. The room geometry doesn't fill every pixel (the
              leftward art nudge + wide aspect ratios leave a sliver
              past the side wall); without this that sliver showed the
              page's dark indigo backdrop. Matching the wall tone makes
              any uncovered edge read as "more wall" instead of a void. */}
          {showRoom && <color attach="background" args={[currentWallColor]} />}
          <Suspense fallback={null}>
          {/* Rotatable lighting driven by time-of-day */}
          <RotatableLighting
            timeOfDay={timeOfDay}
            lampOn={lampOn}
            style={style}
            downlightPos={downlightPos}
            windowPos={windowPos}
            lampPos={lampPos}
            artCenter={artCenter}
          />

          {/* Gallery room behind the art — fixed size, independent of
              the art dimensions. The art, flanking plant, lamp and
              camera focus track the live art center. */}
          {showRoom && (
            <Room
              width={ROOM_REF_WIDTH}
              height={ROOM_REF_HEIGHT}
              artWidth={roomArtWidth}
              artCenterX={artCenterX}
              fillFactor={bookcaseFill}
              timeOfDay={timeOfDay}
              lampOn={lampOn}
              onLampToggle={handleLampToggle}
              wallColor={currentWallColor}
            />
          )}

          {/* The art sits at its final spot for the size; after the room
              rearranges it scales back in. Small pieces sit right of
              centre so the bookshelf can fill the freed left of the
              back wall. */}
          <animated.group
            position-x={displayArtCenterX}
            scale={artScale}
            visible={artVisible}
          >
          {/* Pattern based on style. Wood grain follows the view toggle:
              off → each square renders its flat wood color with no grain. */}
          {style === "geometric" && (
            <GeometricPattern
              showWoodGrain={showWoodGrain}
              showColorInfo={showColorInfo}
            />
          )}

          {/* Ruler if enabled */}
          {showRuler && (
            <Ruler3D
              width={installedArtWidth}
              height={installedArtHeight}
            />
          )}
          </animated.group>
          {/* Register export only after the complete texture-backed scene
              has resolved, preventing an early click from saving empty tiles. */}
          <FourAngleImageCapture
            wallColor={currentWallColor}
            timeOfDay={timeOfDay}
            lampOn={lampOn}
            artWidthSquares={
              installedArtWidth / ART_SCENE_UNITS_PER_SQUARE
            }
            artHeightSquares={
              installedArtHeight / ART_SCENE_UNITS_PER_SQUARE
            }
            baseDistance={showRoom ? fitMaxDistance : undefined}
            bounds={showRoom ? camBounds : null}
            collisionInset={ROOM_COLLISION_INSET}
            minimumDistance={ROOM_COLLISION_MIN_DISTANCE}
            onReady={setCaptureFourAngleImage}
          />
          </Suspense>

          {/* Controls live OUTSIDE the Suspense boundary. A texture
              load (wood style, or first load with no palette) suspends
              the scene; if the controls were inside, that whole subtree
              falls back to null and the camera freezes ("can't look
              around"). They load nothing async, so keeping them mounted
              regardless is safe. */}
          <StableOrbitControls
            enableDamping={RESPONSIVE_ORBIT_SETTINGS.enableDamping}
            dampingFactor={RESPONSIVE_ORBIT_SETTINGS.dampingFactor}
            enablePan={false}
            touches={TOUCH_GESTURES}
            zoomSpeed={TOUCH_ZOOM_SPEED}
            minDistance={ROOM_COLLISION_MIN_DISTANCE}
            maxDistance={fitMaxDistance}
            minAzimuthAngle={showRoom ? -ORBIT_MAX_AZIMUTH : -ORBIT_FREE_MAX_AZIMUTH}
            maxAzimuthAngle={showRoom ? ORBIT_MAX_AZIMUTH : ORBIT_FREE_MAX_AZIMUTH}
            minPolarAngle={showRoom ? ORBIT_MIN_POLAR : ORBIT_FREE_MIN_POLAR}
            maxPolarAngle={showRoom ? ORBIT_MAX_POLAR : ORBIT_FREE_MAX_POLAR}
            target={initialCameraTarget.current}
            makeDefault
          />
          {!capture.enabled && (
            <ArtworkFraming
              surface="studio"
              controlsVisible={showUIControls}
              editorOpen={editorOpen}
              sheetOpen={mobileOptionsOpen}
              center={artCenter}
              pivot={orbitPivotRatio}
              minimumRange={minimumRange}
              roomLimit={maxCamDistance}
              room={showRoom}
              artWidth={installedArtWidth}
              artHeight={installedArtHeight}
              reset={resetView}
            />
          )}
          <OrbitPivotDrag
            artCenter={artCenter}
            artWidth={installedArtWidth}
            pivotRatioRef={orbitPivotRatio}
          />
          <SmoothWheelZoom
            resetView={resetView}
            minimumDistanceEpsilon={ROOM_COLLISION_MIN_OFFSET}
          />
          {/* Clean capture frames the measured art itself (CaptureFraming); the
              follow easing would pull the camera back to the group origin. */}
          {!capture.enabled && (
            <ArtCameraFollow
              target={artCenter}
              artWidth={installedArtWidth}
              pivotRatioRef={orbitPivotRatio}
            />
          )}
          <CaptureFraming
            enabled={capture.enabled}
            groupX={displayArtCenterX}
            fallback={captureFallbackBounds}
            onFramed={handleCaptureFramed}
          />
          {/* Collision keeps the camera inside the room walls. With the room
              hidden the art is free-floating, so skip it — otherwise the
              invisible walls would cap how far back you can circle around. */}
          {showRoom && (
            <RoomCollision
              bounds={camBounds}
              fallbackMax={maxCamDistance}
              minimumRange={minimumRange}
              fitWidth={Math.max(ROOM_REF_WIDTH, installedArtWidth)}
              fitMargin={ZOOM_FIT_WIDTH_MARGIN}
            />
          )}
        </Canvas>
      </div>

      {!capture.enabled && (
        <ViewerDock
          mobile={isMobile}
          visible={showUIControls}
          concealed={mobileOptionsOpen}
          ready={isImageCaptureReady}
          saving={isSavingImage}
          wallColor={currentWallColor}
          timeOfDay={timeOfDay}
          lampOn={lampOn}
          toggle={() => setShowUIControls(!showUIControls)}
          fit={() => setResetView((n) => n + 1)}
          save={handleSaveImage}
          share={() => setIsShareDialogOpen(true)}
        />
      )}

      {/* Share Dialog */}
      <ShareDialog
        isOpen={isShareDialogOpen}
        onClose={() => setIsShareDialogOpen(false)}
      />
      <PhotoRenderProgress progress={renderProgress} onCancel={cancelRender} onDownload={downloadImage} />

      {/* Empty palette warning */}
      <EmptyPaletteWarning />

    </div>
  );
}

// Desktop controls live in one docked panel: a right-hand column that stops
// above the bottom action bar and scrolls on its own, so nothing runs off the
// screen or sits behind the room. The cards inside lose their individual glass
// treatment and are separated by hairlines instead.
const VIEWER_PANEL_STYLE = cn(
  "border border-white/[0.14] bg-slate-950/95 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl [&_.text-slate-500]:text-slate-400",
  "[&_[data-viewer-control-surface]]:rounded-none [&_[data-viewer-control-surface]]:border-0 [&_[data-viewer-control-surface]]:bg-none [&_[data-viewer-control-surface]]:bg-transparent [&_[data-viewer-control-surface]]:shadow-none [&_[data-viewer-control-surface]]:backdrop-blur-none [&_[data-viewer-control-surface]]:backdrop-saturate-100",
  "[&_[data-viewer-control-surface]>span]:hidden",
);
const VIEWER_DOCKED_PANEL_CLASS = cn(
  VIEWER_PANEL_STYLE,
  "fixed right-4 top-4 z-30 h-[calc(100dvh-6.5rem)] w-[22rem] overflow-hidden rounded-[1.4rem]",
);
const VIEWER_DOCKED_TABS = [
  { id: "artwork", label: "Artwork" },
  { id: "room", label: "Room" },
  { id: "layout", label: "Layout" },
] as const;
type ViewerDockedTab = (typeof VIEWER_DOCKED_TABS)[number]["id"];
const VIEWER_DOCKED_DEFAULT_TAB: ViewerDockedTab = "artwork";
const VIEWER_DOCKED_TABLIST_CLASS =
  "flex flex-1 gap-1";
const VIEWER_DOCKED_TAB_CLASS =
  "min-h-10 flex-1 rounded-xl px-2 py-2 text-sm font-medium tracking-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-amber-100/60";
const VIEWER_DOCKED_TAB_IDLE_CLASS =
  "text-slate-400 hover:bg-white/[0.06] hover:text-slate-100";
const VIEWER_DOCKED_TAB_ACTIVE_CLASS = "bg-white text-slate-950";
const VIEWER_DOCKED_GROUP_CLASS =
  "flex min-h-0 flex-1 flex-col divide-y divide-white/[0.08] overflow-y-auto overscroll-contain pb-3 [&>*]:shrink-0 [&[hidden]]:hidden";

function ViewerDockedTabs({
  active,
  onChange,
}: {
  active: ViewerDockedTab;
  onChange: (tab: ViewerDockedTab) => void;
}) {
  return (
    <div role="tablist" aria-label="Viewer controls" className={VIEWER_DOCKED_TABLIST_CLASS}>
      {VIEWER_DOCKED_TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`viewer-tab-${tab.id}`}
          aria-selected={active === tab.id}
          tabIndex={active === tab.id ? 0 : -1}
          onKeyDown={(event) => {
            const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
            if (!keys.includes(event.key)) return;
            event.preventDefault();
            const tabs = VIEWER_DOCKED_TABS;
            const current = tabs.indexOf(tab);
            const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
              : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
            onChange(tabs[next].id);
            document.getElementById("viewer-tab-" + tabs[next].id)?.focus();
          }}
          aria-controls={`viewer-panel-${tab.id}`}
          className={cn(
            VIEWER_DOCKED_TAB_CLASS,
            active === tab.id
              ? VIEWER_DOCKED_TAB_ACTIVE_CLASS
              : VIEWER_DOCKED_TAB_IDLE_CLASS,
          )}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

// Inactive tabs stay mounted (just hidden) so their controls keep their state.
function ViewerOptionsGroup({
  id,
  active,
  children,
}: {
  id: ViewerDockedTab;
  active: ViewerDockedTab;
  children: ReactNode;
}) {
  return (
    <section
      role="tabpanel"
      id={`viewer-panel-${id}`}
      aria-labelledby={`viewer-tab-${id}`}
      hidden={active !== id}
      className={VIEWER_DOCKED_GROUP_CLASS}
    >
      {children}
    </section>
  );
}

function ViewerOptionsStack({
  mobile = false,
  timeOfDay,
  onTimeOfDayChange,
  wallColor,
  onWallColorChange,
  showArtworkExtension,
}: {
  mobile?: boolean;
  timeOfDay: TimeOfDay;
  onTimeOfDayChange: (value: TimeOfDay) => void;
  wallColor: string;
  onWallColorChange: (value: string) => void;
  showArtworkExtension: boolean;
}) {
  const [dockedTab, setDockedTab] = useState<ViewerDockedTab>(
    VIEWER_DOCKED_DEFAULT_TAB,
  );
  const designAndSize = (
    <ViewerControlSurface ariaLabel="Design and size">
      <div className="grid grid-cols-[1fr_auto] items-start gap-3 px-4 pt-3 pb-1">
        <div className="design-card flex min-w-0 flex-col items-start gap-1.5 [&_button]:max-w-full">
          <span className="text-xs font-medium text-slate-300">Design</span>
          <DesignCard compact bare />
        </div>
        <div className="size-card flex flex-col items-start gap-1.5">
          <span className="text-xs font-medium text-slate-300">Grid size</span>
          <SizeCard compact bare />
        </div>
      </div>
    </ViewerControlSurface>
  );
  const patternControls = (
    <div className="pattern-controls">
      <PatternControls showArtworkExtension={showArtworkExtension} />
    </div>
  );

  return (
    <div className="flex h-full select-none flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-white/10 p-2">
        <ViewerDockedTabs active={dockedTab} onChange={setDockedTab} />
        {mobile && (
          <Dialog.Close aria-label="Close options" className="grid size-10 shrink-0 place-items-center rounded-full text-slate-200 hover:bg-white/10">
            <X className="size-5" />
          </Dialog.Close>
        )}
      </div>
      <ViewerOptionsGroup id="artwork" active={dockedTab}>
        {designAndSize}
        <SquareSizeControls compact />
        {patternControls}
        <ViewControls />
      </ViewerOptionsGroup>
      <ViewerOptionsGroup id="room" active={dockedTab}>
        <RoomViewSwitch />
        <LightingControls value={timeOfDay} onChange={onTimeOfDayChange} />
        <WallColorControls value={wallColor} onChange={onWallColorChange} />
      </ViewerOptionsGroup>
      <ViewerOptionsGroup id="layout" active={dockedTab}>
        {mobile && <div className="flex justify-center p-3"><DraftSetControls compact={false} /></div>}
        <PanelLayoutControls />
        <PaletteVersionSwitcher />
      </ViewerOptionsGroup>
    </div>
  );
}

function WallColorControls({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const showRoom = useCustomStore((state) => state.viewSettings.showRoom);
  return (
    <ViewerControlSurface ariaLabel="Wall color">
      <ViewerControlDisclosure
        title="Wall color"
        description={showRoom ? "Preview a tone or find a named paint" : "Picking a color turns on room view"}
        icon={PaintBucket}
        compact
        contentClassName="space-y-2 p-4"
      >
        <WallColorPicker value={value} onChange={onChange} />
        <div className="my-3 h-px bg-white/[0.07]" />
        <PaintColorPicker value={value} onChange={onChange} />
      </ViewerControlDisclosure>
    </ViewerControlSurface>
  );
}
