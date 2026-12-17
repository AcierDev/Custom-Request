"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { isIOSARCapable } from "@/lib/ar/isIOS";
import { getQuickLookHref } from "@/lib/ar/quickLook";
import { getSceneViewerIntent, SCENE_VIEWER_FALLBACK_HASH, supportsAndroidSceneViewer } from "@/lib/ar/sceneViewer";
import { isCurrentFile, useArtworkModel } from "@/lib/ar/useArtworkModel";
import { isWebXRARSupported, startWebXRARSession, type WebXRARController } from "@/lib/ar/webxrSession";
import { ARWebXROverlay } from "@/components/ARWebXROverlay";

type Mode = "ios" | "webxr" | "google";
type Notice = "file" | "camera" | "unavailable" | null;

interface ARButtonProps {
  variant?: "viewer" | "shared";
  className?: string;
}

const AR_ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2 7V4a2 2 0 0 1 2-2h3m10 0h3a2 2 0 0 1 2 2v3m0 10v3a2 2 0 0 1-2 2h-3M7 22H4a2 2 0 0 1-2-2v-3M5 16l3-8 3 8m-5-2.5h4M14 16V8h2.6a2.1 2.1 0 0 1 0 4.2H14m2 0 3 3.8'/%3E%3C/svg%3E";

function ARIcon() {
  return <Image src={AR_ICON} width={19} height={19} alt="" unoptimized />;
}

export function ARButton({ variant = "viewer", className }: ARButtonProps) {
  const [browserAR, setBrowserAR] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [session, setSession] = useState<"idle" | "opening" | "ready">("idle");
  const [placed, setPlaced] = useState(false);
  const [surfaceAvailable, setSurfaceAvailable] = useState(false);
  const overlay = useRef<HTMLDivElement>(null);
  const controller = useRef<WebXRARController | null>(null);
  const pending = useRef<AbortController | null>(null);
  const format = mode === "ios" ? "usdz" : mode === "google" ? "glb" : null;
  const { snapshot, file, failed, prepare } = useArtworkModel(format);

  useEffect(() => {
    let active = true;
    const apple = isIOSARCapable();
    const google = supportsAndroidSceneViewer(navigator.userAgent, location.protocol);
    const fallback = () => {
      if (google && location.hash === SCENE_VIEWER_FALLBACK_HASH) {
        history.replaceState(history.state, "", location.pathname + location.search);
        setNotice("unavailable");
      }
    };
    window.addEventListener("hashchange", fallback);
    // Some Android browsers expose XR but never finish the capability probe.
    // Keep the native fallback available even on those devices.
    let timeout: ReturnType<typeof setTimeout>;
    const probe = apple ? Promise.resolve(false) : Promise.race([
      isWebXRARSupported(),
      new Promise<false>((resolve) => { timeout = setTimeout(() => resolve(false), 2500); }),
    ]);
    void probe.then((ok) => {
      if (!active) return;
      clearTimeout(timeout);
      fallback();
      setBrowserAR(ok);
      setMode(apple ? "ios" : ok ? "webxr" : google ? "google" : null);
    });
    return () => {
      active = false;
      clearTimeout(timeout);
      window.removeEventListener("hashchange", fallback);
      pending.current?.abort();
      pending.current = null;
    };
  }, []);

  if (!mode) return null;

  const exit = () => {
    const request = pending.current;
    pending.current = null;
    controller.current = null;
    request?.abort();
    setSession("idle");
    setPlaced(false);
    setSurfaceAvailable(false);
  };

  const openCamera = () => {
    if (!overlay.current || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setNotice(null);
    setSession("opening");
    setPlaced(false);
    setSurfaceAvailable(false);
    // Keep requestSession on the tap. A startup failure can fire "end"
    // before rejecting, so let the rejection choose the recovery UI.
    let ended = false;
    void startWebXRARSession({
      signal: request.signal,
      overlayRoot: overlay.current,
      onEnd() {
        ended = true;
        if (pending.current === request && controller.current) exit();
      },
      onPlacedChange: setPlaced,
      onSurfaceChange: setSurfaceAvailable,
    }).then((next) => {
      if (pending.current !== request) return;
      if (ended) return exit();
      controller.current = next;
      setSession("ready");
    }).catch(() => {
      if (pending.current !== request) return;
      exit();
      setNotice("camera");
    });
  };

  const requestFile = () => {
    setNotice("file");
    prepare();
  };
  const waiting = notice === "file" && !file && !failed;
  const canStart = !!snapshot?.instances.length && session === "idle";
  const label = waiting ? "Preparing AR…" : "View on your wall in AR";
  const href = file && (file.format === "usdz"
    ? getQuickLookHref(file.url, location.href)
    : getSceneViewerIntent(file.url, location.href, "wall"));

  const action = (style: string, showLabel: boolean, title: string) =>
    file && href && canStart ? (
      <a
        href={href}
        title={title}
        aria-label={title}
        rel={file.format === "usdz" ? "ar" : undefined}
        className={cn(style, showLabel && "after:content-[attr(aria-label)]")}
        onClick={(event) => {
          if (!isCurrentFile(file)) {
            event.preventDefault();
            requestFile();
          } else {
            // Let the browser follow the native link before dismissing the notice.
            requestAnimationFrame(() => setNotice(null));
          }
        }}
      >
        {/* Quick Look requires a single image as the link's sole child. */}
        <ARIcon />
      </a>
    ) : (
      <button
        type="button"
        title={title}
        aria-label={title}
        disabled={!canStart || waiting}
        className={style}
        onClick={mode === "webxr" ? openCamera : requestFile}
      >
        {waiting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ARIcon />}
        {showLabel && <span>{title}</span>}
      </button>
    );

  return (
    <>
      {action(cn(
        "glass-surface inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-white ring-1 ring-white/20 hover:bg-gray-900/50 disabled:opacity-70",
        variant === "shared" ? "h-11 px-5 text-sm font-medium shadow-lg" : "h-9 px-3 text-xs font-medium",
        className
      ), variant === "shared", label)}
      {mode === "webxr" && createPortal(
        <div ref={overlay} className="pointer-events-none fixed inset-0 z-[120]">
          {session !== "idle" && (
            <ARWebXROverlay
              ready={session === "ready"}
              placed={placed}
              surfaceAvailable={surfaceAvailable}
              onPlace={() => controller.current?.place()}
              onManualPlace={(meters) => controller.current?.placeManually?.(meters)}
              onReset={() => controller.current?.reset()}
              onExit={exit}
            />
          )}
        </div>,
        document.body
      )}
      {notice && createPortal(
        <div className="fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[125] mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-stone-900 p-3 pl-4 text-sm text-white shadow-xl">
          <div className="flex-1" role="status">
            {notice === "camera" ? "Couldn’t start AR. Check camera access in Chrome."
              : notice === "unavailable" ? "Google AR didn’t open. Try Chrome and update Google Play Services for AR."
              : failed ? "Couldn’t prepare the artwork. Check your connection."
              : waiting ? "Preparing your artwork…" : "Your artwork is ready."}
          </div>
          {notice === "file" && !waiting && action(
            "inline-flex shrink-0 items-center gap-2 rounded-full bg-white/15 px-3 py-2 font-medium",
            true, failed ? "Retry" : "Open AR"
          )}
          {notice === "unavailable" && browserAR && (
            <button
              type="button"
              className="shrink-0 rounded-full bg-white/15 px-3 py-2 font-medium"
              onClick={() => { setMode("webxr"); setNotice(null); }}
            >
              Use browser AR
            </button>
          )}
          {notice === "camera" && supportsAndroidSceneViewer(navigator.userAgent, location.protocol) && (
            <button
              type="button"
              className="shrink-0 rounded-full bg-white/15 px-3 py-2 font-medium"
              onClick={() => { setMode("google"); setNotice("file"); }}
            >
              Try Google AR
            </button>
          )}
          <button type="button" aria-label="Dismiss" className="p-2" onClick={() => setNotice(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>,
        document.body
      )}
    </>
  );
}
