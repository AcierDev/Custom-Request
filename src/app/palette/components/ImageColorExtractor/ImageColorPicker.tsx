"use client";

import type React from "react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Crosshair, Scan, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { appPath } from "@/lib/appPaths";
import {
  averagePhotoColor,
  CENTERED,
  fitPhoto,
  movedToPan,
  photoPixelAt,
  photoRegion,
  type PhotoFrame,
  type Point,
} from "./photoPicker";

const MIN_ZOOM_LEVEL = 0.5;
const MAX_ZOOM_LEVEL = 5;
const ZOOM_MULTIPLIER = 1.5;
const MAGNIFIER_SIZE = 21;
const MAGNIFIER_RADIUS = Math.floor(MAGNIFIER_SIZE / 2);
const AREA_SAMPLE_MIN_PERCENT = 1;
const AREA_SAMPLE_MAX_PERCENT = 25;
const AREA_SAMPLE_STEP_PERCENT = 1;
const DEFAULT_AREA_SAMPLE_PERCENT = 6;
const AREA_AVERAGE_MAX_DIMENSION_PX = 96;
const PERCENT_SCALE = 100;

type SamplingMode = "pixel" | "area";

interface Gesture {
  id: number;
  start: Point;
  origin: Point;
  dragging: boolean;
}

interface Preview {
  pixel: Point;
  position: Point;
  color: string | null;
  area: React.CSSProperties | null;
  loupeRight: boolean;
}

interface ImageColorPickerProps {
  imageUrl: string;
  onColorSelect: (hex: string) => void;
  selectedColor: string | null;
}

export function ImageColorPicker({
  imageUrl,
  onColorSelect,
  selectedColor,
}: ImageColorPickerProps) {
  const [imageRatio, setImageRatio] = useState(1.4);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panOffset, setPanOffset] = useState(CENTERED);
  const [samplingMode, setSamplingMode] = useState<SamplingMode>("pixel");
  const [areaSamplePercent, setAreaSamplePercent] = useState(DEFAULT_AREA_SAMPLE_PERCENT);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const averageCanvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const magnifierCanvasRef = useRef<HTMLCanvasElement>(null);
  const instructionsId = useId();

  const frameFor = useCallback((zoom: number, pan: Point) => {
    const container = containerRef.current;
    const image = imageRef.current;
    if (!container?.clientWidth || !container.clientHeight ||
        !image?.complete || !image.naturalWidth || !image.naturalHeight) return null;
    return fitPhoto(
      { width: image.naturalWidth, height: image.naturalHeight },
      { width: container.clientWidth, height: container.clientHeight },
      zoom,
      pan,
    );
  }, []);

  const clearGesture = useCallback(() => {
    gesture.current = null;
    setIsDragging(false);
    setPreview(null);
  }, []);

  useEffect(() => {
    setZoomLevel(1);
    setPanOffset(CENTERED);
    clearGesture();
  }, [imageUrl, clearGesture]);

  useEffect(() => {
    clearGesture();
  }, [samplingMode, areaSamplePercent, clearGesture]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      clearGesture();
      setPanOffset((current) => frameFor(zoomLevel, current)?.pan ?? CENTERED);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [clearGesture, frameFor, zoomLevel]);

  // Draw only the source pixels under the loupe and averaging window. A
  // full-sized phone photo may be larger than the browser's canvas limit.
  const sample = (frame: PhotoFrame, pixel: Point, commit: boolean) => {
    const image = imageRef.current;
    const loupe = magnifierCanvasRef.current?.getContext("2d", { willReadFrequently: true });
    if (!image || !loupe) return;
    const { source, scale, left, top } = frame;
    const crop = photoRegion(source, pixel, MAGNIFIER_SIZE);
    loupe.clearRect(0, 0, MAGNIFIER_SIZE, MAGNIFIER_SIZE);
    loupe.imageSmoothingEnabled = false;
    loupe.drawImage(
      image, crop.x, crop.y, crop.width, crop.height,
      MAGNIFIER_RADIUS + crop.x - pixel.x, MAGNIFIER_RADIUS + crop.y - pixel.y,
      crop.width, crop.height,
    );

    let color: string | null;
    let area: Preview["area"] = null;
    if (samplingMode === "area") {
      const canvas = averageCanvasRef.current;
      const context = canvas?.getContext("2d", { willReadFrequently: true });
      if (!canvas || !context) return;
      const size = Math.max(1, Math.round(Math.min(source.width, source.height) * areaSamplePercent / 100));
      const bounds = photoRegion(source, pixel, size);
      const width = Math.min(bounds.width, AREA_AVERAGE_MAX_DIMENSION_PX);
      const height = Math.min(bounds.height, AREA_AVERAGE_MAX_DIMENSION_PX);
      context.clearRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(
        image, bounds.x, bounds.y, bounds.width, bounds.height,
        0, 0, width, height,
      );
      color = averagePhotoColor(context.getImageData(0, 0, width, height).data);
      area = {
        left: left + bounds.x * scale,
        top: top + bounds.y * scale,
        width: bounds.width * scale,
        height: bounds.height * scale,
      };
    } else {
      color = averagePhotoColor(loupe.getImageData(MAGNIFIER_RADIUS, MAGNIFIER_RADIUS, 1, 1).data);
    }
    const position = { x: left + (pixel.x + 0.5) * scale, y: top + (pixel.y + 0.5) * scale };
    setPreview({ pixel, position, color, area, loupeRight: position.x < frame.viewport.width / 2 });
    if (commit && color) onColorSelect(color);
  };

  const samplePointer = (event: React.PointerEvent<HTMLDivElement>, commit = false) => {
    const frame = frameFor(zoomLevel, panOffset);
    if (!frame) return;
    const target = event.currentTarget;
    const rect = target.getBoundingClientRect();
    const pixel = photoPixelAt(frame, {
      x: event.clientX - rect.left - target.clientLeft,
      y: event.clientY - rect.top - target.clientTop,
    });
    if (pixel) sample(frame, pixel, commit);
    else setPreview(null);
  };

  const startGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) {
      clearGesture();
      return;
    }
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      id: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      origin: panOffset,
      dragging: event.shiftKey,
    };
    setIsDragging(event.shiftKey);
    if (event.shiftKey) setPreview(null);
    else samplePointer(event);
  };

  const moveGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    if (!active) {
      if (event.pointerType !== "touch" && event.buttons === 0) samplePointer(event);
      return;
    }
    if (active.id !== event.pointerId) return;
    const point = { x: event.clientX, y: event.clientY };
    if (!active.dragging && !movedToPan(active.start, point)) return;
    active.dragging = true;
    setPreview(null);
    if (zoomLevel <= 1) return;
    setIsDragging(true);
    const frame = frameFor(zoomLevel, {
      x: active.origin.x + point.x - active.start.x,
      y: active.origin.y + point.y - active.start.y,
    });
    if (frame) setPanOffset(frame.pan);
  };

  const endGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    gesture.current = null;
    setIsDragging(false);
    const end = { x: event.clientX, y: event.clientY };
    // A release may arrive before another move, particularly in Mobile Safari.
    if (!active.dragging && !movedToPan(active.start, end)) samplePointer(event, true);
    else setPreview(null);
  };

  const cancelGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    if (gesture.current?.id === event.pointerId) clearGesture();
  };

  const changeZoom = (zoom: number) => {
    clearGesture();
    const clamped = Math.max(MIN_ZOOM_LEVEL, Math.min(MAX_ZOOM_LEVEL, zoom));
    const frame = frameFor(clamped, {
      x: panOffset.x * clamped / zoomLevel,
      y: panOffset.y * clamped / zoomLevel,
    });
    setPanOffset(clamped <= 1 ? CENTERED : frame?.pan ?? CENTERED);
    setZoomLevel(clamped);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
    const commit = event.key === "Enter" || event.key === " ";
    if (!commit && !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const frame = frameFor(zoomLevel, panOffset);
    if (!frame) return;
    const { viewport, source } = frame;
    const center = { x: viewport.width / 2, y: viewport.height / 2 };
    const point = preview?.pixel ?? photoPixelAt(frame, center);
    if (!point) return;
    const step = event.shiftKey ? 10 : 1;
    const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    const pixel = {
      x: Math.max(0, Math.min(source.width - 1, point.x + dx)),
      y: Math.max(0, Math.min(source.height - 1, point.y + dy)),
    };
    const x = frame.left + (pixel.x + 0.5) * frame.scale;
    const y = frame.top + (pixel.y + 0.5) * frame.scale;
    const next = fitPhoto(source, viewport, zoomLevel, {
      x: frame.pan.x + Math.max(0, Math.min(viewport.width - 1, x)) - x,
      y: frame.pan.y + Math.max(0, Math.min(viewport.height - 1, y)) - y,
    });
    setPanOffset(next.pan);
    sample(next, pixel, commit);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            type="button"
            className="h-10 w-10 p-0"
            onClick={() => changeZoom(zoomLevel / ZOOM_MULTIPLIER)}
            disabled={zoomLevel <= MIN_ZOOM_LEVEL}
            aria-label="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="min-w-[60px] text-center text-sm font-medium">
            {Math.round(zoomLevel * PERCENT_SCALE)}%
          </span>
          <Button
            variant="outline"
            size="sm"
            type="button"
            className="h-10 w-10 p-0"
            onClick={() => changeZoom(zoomLevel * ZOOM_MULTIPLIER)}
            disabled={zoomLevel >= MAX_ZOOM_LEVEL}
            aria-label="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            type="button"
            className="h-10 w-10 p-0"
            onClick={() => changeZoom(1)}
            aria-label="Reset zoom and pan"
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
        <div className="text-xs text-slate-300">
          {zoomLevel > 1 ? "Drag to pan · Tap or click to pick" : "Tap or click to pick · Zoom in to pan"}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 flex-wrap sm:flex-row sm:items-center">
        <div
          className="grid shrink-0 grid-cols-2 rounded-lg bg-black/20 p-1"
          role="group"
          aria-label="Color sampling mode"
        >
          <button
            type="button"
            aria-pressed={samplingMode === "pixel"}
            onClick={() => setSamplingMode("pixel")}
            className={`flex items-center justify-center gap-1.5 min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              samplingMode === "pixel"
                ? "bg-sky-200 text-slate-950 shadow-sm"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Pixel
          </button>
          <button
            type="button"
            aria-pressed={samplingMode === "area"}
            onClick={() => setSamplingMode("area")}
            className={`flex items-center justify-center gap-1.5 min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              samplingMode === "area"
                ? "bg-sky-200 text-slate-950 shadow-sm"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Scan className="h-3.5 w-3.5" />
            Area average
          </button>
        </div>

        {samplingMode === "area" ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:min-w-52">
            <span className="whitespace-nowrap text-xs text-slate-400">
              Area size
            </span>
            <Slider
              value={[areaSamplePercent]}
              min={AREA_SAMPLE_MIN_PERCENT}
              max={AREA_SAMPLE_MAX_PERCENT}
              step={AREA_SAMPLE_STEP_PERCENT}
              onValueChange={([value]) => setAreaSamplePercent(value)}
              aria-label="Area sample size"
              className="min-w-12 flex-1"
            />
            <span className="w-9 text-right font-mono text-xs text-slate-300">
              {areaSamplePercent}%
            </span>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            Samples one pixel at the marked point.
          </p>
        )}
      </div>


      <div className="space-y-2">
        <div
          ref={containerRef}
          tabIndex={0}
          role="group"
          aria-label="Image color picker"
          aria-describedby={instructionsId}
          className={`relative max-h-[min(450px,55dvh)] min-h-44 w-full select-none overflow-hidden rounded-lg border border-white/10 bg-black/20 outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${isDragging ? "cursor-grabbing" : "cursor-crosshair"}`}
          style={{ aspectRatio: imageRatio, touchAction: zoomLevel > 1 ? "pinch-zoom" : "pan-y pinch-zoom" }}
          onPointerDown={startGesture}
          onPointerMove={moveGesture}
          onPointerUp={endGesture}
          onPointerCancel={cancelGesture}
          onLostPointerCapture={cancelGesture}
          onPointerLeave={(event) => {
            if (!gesture.current && event.pointerType === "mouse") setPreview(null);
          }}
          onKeyDown={handleKeyDown}
        >
          <img
            ref={imageRef}
            onLoad={e => {
              const { naturalWidth, naturalHeight } = e.currentTarget;
              if (naturalHeight) setImageRatio(naturalWidth / naturalHeight);
            }}
            src={appPath(imageUrl || "/placeholder.svg")}
            alt="Photo for color sampling"
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            style={{ transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomLevel})` }}
            draggable={false}
          />
          <canvas
            ref={averageCanvasRef}
            width={AREA_AVERAGE_MAX_DIMENSION_PX}
            height={AREA_AVERAGE_MAX_DIMENSION_PX}
            hidden
          />

          {preview?.area && (
            <div
              className="pointer-events-none absolute rounded-sm border-2 border-white ring-1 ring-black/50"
              style={preview.area}
            />
          )}
          {preview && (
            <Crosshair
              aria-hidden
              className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
              style={{ left: preview.position.x, top: preview.position.y }}
            />
          )}

          {/* The loupe stays inside the frame. It never moves the image
              being sampled and switches corners to stay clear of the tap. */}
          <div
            aria-hidden
            className={`pointer-events-none absolute top-2 w-[min(42%,7.5rem)] overflow-hidden rounded-lg border border-white/30 bg-slate-950 shadow-xl ${preview ? "" : "invisible"} ${preview?.loupeRight ? "right-2" : "left-2"}`}
          >
            <div className="relative">
              <canvas
                ref={magnifierCanvasRef}
                width={MAGNIFIER_SIZE}
                height={MAGNIFIER_SIZE}
                className="block aspect-square w-full"
                style={{ imageRendering: "pixelated" }}
              />
              <Crosshair className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
            </div>
            <div className="flex items-center justify-center gap-1.5 p-1 font-mono text-xs text-white">
              {preview?.color && (
                <span className="h-3 w-3 shrink-0 rounded-sm border border-white/30" style={{ backgroundColor: preview.color }} />
              )}
              {preview?.color ?? "Transparent"}
            </div>
          </div>
        </div>
        <p id={instructionsId} className="text-xs text-slate-400 [@media(pointer:coarse)]:sr-only">
          Shift + drag to pan when zoomed. Arrow keys move the sample. Enter picks it.
        </p>
      </div>

      {selectedColor && (
        <div role="status" className="flex items-center gap-2 rounded-md bg-gray-800/40 p-2">
          <span
            className="h-6 w-6 shrink-0 rounded-md border border-white/10"
            style={{ backgroundColor: selectedColor }}
          />
          <span className="font-mono text-sm">{selectedColor}</span>
          <span className="ml-auto text-xs text-slate-400">Selected color</span>
        </div>
      )}
    </div>
  );
}
