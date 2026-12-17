//╔═══╗ ════════════════════════════════════════════════════════════════ ╔═══╗
//║ 🤖 WEBXR AR SESSION (Android)                                         ║
//╚═══╝ ════════════════════════════════════════════════════════════════ ╚═══╝
//
// iOS hands off to Apple AR Quick Look (a closed system view we can't draw into).
// Android Chrome supports WebXR `immersive-ar`, which lets us run our OWN three.js
// render loop over the camera AND overlay our OWN interactive DOM controls (the
// `dom-overlay` feature). That's what makes in-AR Reset / Size / Design controls
// possible here but not on iPhone.
//
// Flow: requestSession (must be synchronous in the user tap to keep the gesture)
// → align to a tracked wall or set the distance manually → place the artwork
// built from the current snapshot → the DOM overlay drives reset/size/design.
// Changing size/design mutates the store, GeometricPattern (still mounted on the
// page behind the overlay) republishes the snapshot, and we rebuild the mesh.
// Floor models are loaded before opening the camera and use only upward-facing surface hits.

import * as THREE from "three";
import {
  getArtSnapshot,
  subscribeArtSnapshot,
  type ArtSnapshot,
} from "./artSnapshot";
import { buildExportScene } from "./buildExportScene";
import { appPath } from "../appPaths.ts";
import { createFloorHitTracker } from "./floorPlacement";
import { createFloorDrag } from "./floorDrag";
import { alignArtBacking, createWallHitTracker, placeAtDistance, placeOnWall } from "./wallPlacement";

const GRAIN_ATLAS_URL = "/textures/grain-atlas.png";

// Reticle ring (metres) shown on the targeted surface before placement.
const RETICLE_INNER_RADIUS = 0.07;
const RETICLE_OUTER_RADIUS = 0.09;
const RETICLE_SEGMENTS = 32;
const RETICLE_COLOR = 0x818cf8; // indigo-400, matches the app accent
const STARTUP_TIMEOUT_MS = 15_000;
const FLOOR_AR_RENDER_DENSITY = 2;
const FLOOR_AR_MIN_FRAMEBUFFER_SCALE = 0.65;

// Lighting for the matte (Lambertian) art materials. Light estimation would be
// nicer but adds complexity; a sky/ground hemisphere plus a soft key reads well.
const HEMI_SKY_COLOR = 0xffffff;
const HEMI_GROUND_COLOR = 0x444455;
const HEMI_INTENSITY = 1.15;
const KEY_INTENSITY = 0.9;
const KEY_DIRECTION: [number, number, number] = [0.4, 1, 0.6];

export interface WebXRARController {
  /** End the session (also fires onEnd via the session 'end' event). */
  end: () => void;
  /** Place at the current hit-test marker, if a surface is available. */
  place: () => void;
  /** Artwork only. Estimate distance along the camera ray if wall tracking fails. */
  placeManually?: (meters: number) => void;
  /** Un-place the piece and show the reticle again so it can be re-placed. */
  reset: () => void;
  /** Rotate a placed floor model about its vertical axis without resizing it. */
  rotate: (radians: number) => void;
  /** Move a placed floor model from normalized device coordinates. */
  startDrag: (x: number, y: number) => boolean;
  moveDrag: (x: number, y: number) => void;
  endDrag: () => void;
}

export interface PreparedFloorARModel {
  /** Free a prepared model that will not be passed to a session. */
  dispose(): void;
}

const preparedFloorModels = new WeakMap<PreparedFloorARModel, THREE.Group>();

function takeFloorModel(prepared: PreparedFloorARModel): THREE.Group | undefined {
  const model = preparedFloorModels.get(prepared);
  preparedFloorModels.delete(prepared);
  return model;
}

export interface StartWebXROptions {
  /** Element used as the WebXR dom-overlay root (must already be in the DOM). */
  overlayRoot: HTMLElement;
  /** Single-use Y-up, floor-origin model in meters. The session takes ownership. */
  floorModel?: PreparedFloorARModel;
  /** Cancel a pending launch or end a running session. */
  signal?: AbortSignal;
  /** Fired when the session ends (user exit, system dismiss, or error cleanup). */
  onEnd: () => void;
  /** Fired whenever the piece becomes placed / un-placed. */
  onPlacedChange?: (placed: boolean) => void;
  /** Fired when the placement marker appears or disappears. */
  onSurfaceChange?: (available: boolean) => void;
}

/** True only where an immersive-ar session can actually start (Android Chrome). */
export async function isWebXRARSupported(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !navigator.xr) return false;
    return await navigator.xr.isSessionSupported("immersive-ar");
  } catch {
    return false;
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`AR: failed to load ${url}`));
    img.src = appPath(url);
  });
}

/**
 * Recursively free a group's geometries, materials and textures, including
 * textures or buffers shared by multiple meshes or material slots.
 */
export function disposeGroup(group: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mat = mesh.material;
    const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const material of mats) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) textures.add(value);
    }
    material.dispose();
  }
  geometries.forEach((geometry) => geometry.dispose());

  const images = new Set<ImageBitmap>();
  for (const texture of textures) {
    const image = texture.source.data;
    if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) {
      images.add(image);
    }
    texture.dispose();
  }
  images.forEach((image) => image.close());
}

/** Reject promptly if a browser operation cannot observe an AbortSignal itself. */
function waitForActive<T>(pending: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return pending;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    pending.then((value) => {
      signal.removeEventListener("abort", abort);
      resolve(value);
    }, (error: unknown) => {
      signal.removeEventListener("abort", abort);
      reject(error);
    });
  });
}

/** Download and decode a divider before the user opens the immersive camera. */
export async function prepareFloorARModel(url: string, signal: AbortSignal): Promise<PreparedFloorARModel> {
  signal.throwIfAborted();
  const loading = new AbortController();
  const cancelLoading = () => loading.abort(signal.reason);
  signal.addEventListener("abort", cancelLoading, { once: true });
  let decoded: THREE.Group | undefined;
  const timeout = setTimeout(
    () => loading.abort(new Error("AR: the divider did not load in time.")),
    STARTUP_TIMEOUT_MS,
  );
  try {
    const [response, { GLTFLoader }] = await waitForActive(Promise.all([
      fetch(url, { signal: loading.signal }),
      import("three/examples/jsm/loaders/GLTFLoader.js"),
    ]), loading.signal);
    if (!response.ok) throw new Error(`AR: model request failed (${response.status}).`);
    const data = await waitForActive(response.arrayBuffer(), loading.signal);
    loading.signal.throwIfAborted();
    const base = new URL(".", response.url || new URL(url, window.location.href)).href;
    const decoding = new GLTFLoader().parseAsync(data, base).then(({ scene }) => {
      if (loading.signal.aborted) {
        disposeGroup(scene);
        loading.signal.throwIfAborted();
      }
      decoded = scene;
      return scene;
    });
    const model = await waitForActive(decoding, loading.signal);
    const prepared: PreparedFloorARModel = {
      dispose() {
        const unused = takeFloorModel(prepared);
        if (unused) disposeGroup(unused);
      },
    };
    preparedFloorModels.set(prepared, model);
    decoded = undefined;
    return prepared;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancelLoading);
    if (decoded) disposeGroup(decoded);
  }
}

/**
 * Start an immersive-ar session and wire up placement + live rebuilds.
 * MUST be called synchronously inside a user gesture (the very first thing it
 * does is requestSession, before any await, so transient activation survives).
 */
export async function startWebXRARSession(
  opts: StartWebXROptions
): Promise<WebXRARController> {
  const { floorModel, signal } = opts;
  let floorScene = floorModel && takeFloorModel(floorModel);
  if (floorModel && !floorScene) throw new Error("AR: the prepared divider is unavailable.");

  function disposePendingFloor() {
    if (!floorScene) return;
    disposeGroup(floorScene);
    floorScene = undefined;
  }

  let permissionSession: XRSession | undefined;
  let session: XRSession;
  const cancelPermission = () => {
    disposePendingFloor();
    void permissionSession?.end().catch(() => {});
  };

  try {
    signal?.throwIfAborted();
    if (typeof navigator === "undefined" || !navigator.xr) {
      throw new Error("WebXR is not available on this device.");
    }

    // Do not wait before requesting the session. Only the original tap can open it.
    signal?.addEventListener("abort", cancelPermission, { once: true });
    const pending = navigator.xr.requestSession("immersive-ar", {
      requiredFeatures: floorModel ? ["hit-test", "dom-overlay"] : ["dom-overlay"],
      optionalFeatures: floorModel ? [] : ["hit-test"],
      domOverlay: { root: opts.overlayRoot },
    }).then((opened) => {
      permissionSession = opened;
      if (signal?.aborted) {
        cancelPermission();
        signal.throwIfAborted();
      }
      return opened;
    });
    session = await waitForActive(pending, signal);
  } catch (error) {
    disposePendingFloor();
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancelPermission);
  }

  // Everything cleanup must free is held in mutable bindings assigned as setup
  // proceeds; cleanup null-guards each so it is safe to call at ANY point after
  // requestSession resolves — including when a startup await below rejects.
  let renderer: THREE.WebGLRenderer | null = null;
  let reticle: THREE.Mesh | null = null;
  let artGroup: THREE.Group | null = null;
  let hitTestSource: XRHitTestSource | null = null;
  let unsubscribe: (() => void) | null = null;
  let onSelect: (() => void) | null = null;
  let placed = false;
  let placeManually: WebXRARController["placeManually"];
  let disposed = false;
  const hits = floorModel ? createFloorHitTracker() : createWallHitTracker();
  const floorDrag = floorModel ? createFloorDrag() : null;
  const startup = new AbortController();
  const startupTimer = setTimeout(
    () => startup.abort(new Error("AR: the camera setup did not finish in time.")),
    STARTUP_TIMEOUT_MS,
  );

  function waitForStartup<T>(pending: Promise<T>): Promise<T> {
    return waitForActive(pending, startup.signal);
  }

  const onBeforeSelect = (e: Event) => e.preventDefault();
  const setPlaced = (value: boolean) => {
    placed = value;
    opts.onPlacedChange?.(value);
  };

  const setReticleVisible = (visible: boolean) => {
    if (!reticle || reticle.visible === visible) return;
    reticle.visible = visible;
    opts.onSurfaceChange?.(visible);
  };

  let ending: Promise<void> | null = null;
  function endSession(): Promise<void> {
    return ending ??= session.end().catch(() => {});
  }

  function cancelSession() {
    cleanup();
    void endSession();
  }

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    disposed = true;
    clearTimeout(startupTimer);
    startup.abort();
    signal?.removeEventListener("abort", cancelSession);
    if (onSelect) session.removeEventListener("select", onSelect);
    opts.overlayRoot.removeEventListener(
      "beforexrselect",
      onBeforeSelect as EventListener
    );
    unsubscribe?.();
    // The XR runtime can invalidate the source before dispatching "end".
    try { hitTestSource?.cancel(); } catch { /* Already inactive. */ }
    renderer?.xr.setAnimationLoop(null);
    disposePendingFloor();
    floorDrag?.end();
    if (artGroup) disposeGroup(artGroup);
    if (reticle) {
      reticle.geometry.dispose();
      (reticle.material as THREE.Material).dispose();
    }
    renderer?.dispose();
  };

  // Attach the end handler IMMEDIATELY — so a system dismiss, or our own
  // session.end() in the catch below, always tears down and notifies the caller.
  session.addEventListener("end", () => {
    cleanup();
    opts.onEnd();
  }, { once: true });
  signal?.addEventListener("abort", cancelSession, { once: true });

  try {
    signal?.throwIfAborted();
    const r = new THREE.WebGLRenderer({
      canvas: document.createElement("canvas"),
      alpha: true,
      antialias: !floorModel,
    });
    renderer = r;
    r.setPixelRatio(window.devicePixelRatio);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.xr.enabled = true;
    if (floorModel) {
      r.xr.setFramebufferScaleFactor(THREE.MathUtils.clamp(
        FLOOR_AR_RENDER_DENSITY / window.devicePixelRatio,
        FLOOR_AR_MIN_FRAMEBUFFER_SCALE,
        1,
      ));
    }

    const scene = new THREE.Scene();
    // XR drives the camera each frame; this instance is just the handle three needs.
    const camera = new THREE.PerspectiveCamera();

    scene.add(
      new THREE.HemisphereLight(HEMI_SKY_COLOR, HEMI_GROUND_COLOR, HEMI_INTENSITY)
    );
    const keyLight = new THREE.DirectionalLight(0xffffff, KEY_INTENSITY);
    keyLight.position.set(...KEY_DIRECTION);
    scene.add(keyLight);

    const reticleMesh = new THREE.Mesh(
      new THREE.RingGeometry(
        RETICLE_INNER_RADIUS,
        RETICLE_OUTER_RADIUS,
        RETICLE_SEGMENTS
      ).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: RETICLE_COLOR, side: THREE.DoubleSide })
    );
    reticleMesh.matrixAutoUpdate = false;
    reticleMesh.visible = false;
    reticle = reticleMesh;
    scene.add(reticleMesh);

    // Both exports already use meters. Placement transforms belong to the
    // wrapper so swapping the art never alters its scale or the wall anchor.
    const placement = new THREE.Group();
    placement.visible = false;
    artGroup = placement;
    scene.add(placement);
    if (floorScene) {
      placement.add(floorScene);
      floorScene = undefined;
    } else {
      let grainImg: HTMLImageElement | null = null;
      let grainRequested = false;
      const rebuildArt = (snapshot: ArtSnapshot) => {
        if (disposed || !snapshot.instances.length) return;
        if (snapshot.showWoodGrain && !grainRequested) {
          // Keep the true-size, solid-color version usable on a slow connection.
          grainRequested = true;
          void loadImage(GRAIN_ATLAS_URL).then((image) => {
            if (disposed) return;
            grainImg = image;
            const latest = getArtSnapshot();
            if (latest?.showWoodGrain) rebuildArt(latest);
          }).catch(() => {});
        }
        const next = buildExportScene(snapshot, snapshot.showWoodGrain ? grainImg : null);
        alignArtBacking(next);
        const previous = placement.children[0];
        if (previous) {
          placement.remove(previous);
          disposeGroup(previous);
        }
        placement.add(next);
      };
      const snapshot = getArtSnapshot();
      if (!snapshot?.instances.length) throw new Error("AR: artwork is still loading.");
      rebuildArt(snapshot);
      unsubscribe = subscribeArtSnapshot(rebuildArt);
    }

    r.xr.setReferenceSpaceType("local");
    await waitForStartup(r.xr.setSession(session));

    // Taps on our DOM controls must NOT also place the piece. beforexrselect
    // bubbles from the tapped overlay element; cancelling it suppresses the XR
    // select. The explicit Place button also works when the browser suppresses
    // selects everywhere inside the overlay, including its transparent areas.
    opts.overlayRoot.addEventListener(
      "beforexrselect",
      onBeforeSelect as EventListener
    );

    async function startHitTest() {
      const viewerSpace = await session.requestReferenceSpace("viewer");
      if (disposed) return;
      const source = await session.requestHitTestSource?.({ space: viewerSpace });
      if (disposed) source?.cancel();
      else hitTestSource = source ?? null;
    }
    if (floorModel) {
      await waitForStartup(startHitTest());
      if (!hitTestSource) throw new Error("AR: floor detection is unavailable.");
    } else {
      // A browser may decline hit testing or never resolve the request. The
      // user can still position a full-scale piece at an estimated distance.
      void startHitTest().catch(() => {});
    }

    const camPos = new THREE.Vector3();
    const showPlacement = () => {
      placement.visible = true;
      hits.reset();
      setReticleVisible(false);
      setPlaced(true);
    };
    if (!floorModel) {
      placeManually = (meters) => {
        if (disposed || placed) return;
        const view = r.xr.getCamera().cameras[0];
        if (view && placeAtDistance(placement, view, meters)) showPlacement();
      };
    }
    onSelect = () => {
      if (disposed || placed || !reticleMesh.visible) return;
      const pose = hits.current(performance.now());
      if (!pose) {
        setReticleVisible(false);
        return;
      }
      r.xr.getCamera().getWorldPosition(camPos);
      if (floorModel) {
        placement.position.setFromMatrixPosition(reticleMesh.matrix);
        const { x, z } = placement.position;
        placement.rotation.y = Math.atan2(camPos.x - x, camPos.z - z);
      } else {
        placeOnWall(placement, pose, camPos);
      }
      showPlacement();
    };
    session.addEventListener("select", onSelect);

    // The XR session is already active. renderer.setAnimationLoop would also
    // restart window.requestAnimationFrame, which has no XRFrame or hit data.
    r.xr.setAnimationLoop((_time, frame) => {
      if (disposed) return;
      if (!placed) {
        const refSpace = hitTestSource ? r.xr.getReferenceSpace() : null;
        const results = hitTestSource ? frame.getHitTestResults(hitTestSource) : [];
        const pose = hits.update(results, refSpace, performance.now());
        if (pose) reticleMesh.matrix.fromArray(pose.transform.matrix);
        setReticleVisible(Boolean(pose));
      } else {
        setReticleVisible(false);
      }
      r.render(scene, camera);
    });
    clearTimeout(startupTimer);
  } catch (err) {
    // If startup fails after camera permission, release it and return to the page.
    cleanup();
    await endSession();
    throw err;
  }

  return {
    end: () => void endSession(),
    place: () => onSelect?.(),
    placeManually,
    reset: () => {
      floorDrag?.end();
      if (artGroup) artGroup.visible = false;
      hits.reset();
      setReticleVisible(false);
      setPlaced(false);
    },
    rotate: (radians) => {
      if (floorModel && placed && artGroup) artGroup.rotation.y += radians;
    },
    startDrag: (x, y) => {
      const view = renderer?.xr.getCamera().cameras[0];
      return Boolean(placed && artGroup && view && floorDrag?.begin(view, x, y, artGroup.position));
    },
    moveDrag: (x, y) => {
      const view = renderer?.xr.getCamera().cameras[0];
      if (placed && artGroup && view) floorDrag?.move(view, x, y, artGroup.position);
    },
    endDrag: () => floorDrag?.end(),
  };
}
