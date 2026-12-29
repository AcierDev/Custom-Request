export interface Point {
  x: number;
  y: number;
}

export interface Dimensions {
  width: number;
  height: number;
}

export type PixelRegion = Point & Dimensions;
export type PhotoFrame = ReturnType<typeof fitPhoto>;

export const CENTERED = { x: 0, y: 0 };
const DRAG_THRESHOLD_PX = 5;
const RECOMMENDATION_SAMPLE_SIZE = 100_000;
const clampPan = (value: number, limit: number) =>
  limit > 0 ? Math.min(limit, Math.max(-limit, value)) : 0;

/** Match object-fit: contain and a center-origin zoom, in viewport CSS pixels. */
export function fitPhoto(
  source: Dimensions,
  viewport: Dimensions,
  zoom: number,
  offset: Point,
) {
  const scale = Math.min(viewport.width / source.width, viewport.height / source.height) * zoom;
  const width = source.width * scale;
  const height = source.height * scale;
  const pan = {
    x: clampPan(offset.x, (width - viewport.width) / 2),
    y: clampPan(offset.y, (height - viewport.height) / 2),
  };
  return {
    source, viewport, scale, pan,
    left: (viewport.width - width) / 2 + pan.x,
    top: (viewport.height - height) / 2 + pan.y,
  };
}

/** Map the actual tap, excluding the margins and any release outside the frame. */
export function photoPixelAt(frame: PhotoFrame, point: Point): Point | null {
  const { left, top, scale, source, viewport } = frame;
  if (point.x < 0 || point.y < 0 || point.x >= viewport.width || point.y >= viewport.height) {
    return null;
  }
  const x = Math.floor((point.x - left) / scale);
  const y = Math.floor((point.y - top) / scale);
  return x >= 0 && y >= 0 && x < source.width && y < source.height ? { x, y } : null;
}

/** A gesture that has ever moved beyond tap slop stays a drag until release. */
export function movedToPan(start: Point, current: Point) {
  return Math.hypot(current.x - start.x, current.y - start.y) >= DRAG_THRESHOLD_PX;
}

/** Clip the sample around the requested pixel symmetrically at all four edges. */
export function photoRegion(source: Dimensions, pixel: Point, size: number): PixelRegion {
  const half = Math.floor(size / 2);
  const left = pixel.x - half;
  const top = pixel.y - half;
  const x = Math.max(0, left);
  const y = Math.max(0, top);
  return {
    x, y,
    width: Math.min(source.width, left + size) - x,
    height: Math.min(source.height, top + size) - y,
  };
}

/** Bound the actual readback, even on high-resolution camera photos. */
export function recommendationSize({ width, height }: Dimensions): Dimensions {
  if (!width || !height) return { width: 0, height: 0 };
  const ratio = Math.min(1, Math.sqrt(RECOMMENDATION_SAMPLE_SIZE / (width * height)), 2048 / Math.max(width, height));
  return {
    width: Math.max(1, Math.floor(width * ratio)),
    height: Math.max(1, Math.floor(height * ratio)),
  };
}

export function averagePhotoColor(data: Uint8ClampedArray): string | null {
  let red = 0, green = 0, blue = 0, total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    red += data[i] * alpha;
    green += data[i + 1] * alpha;
    blue += data[i + 2] * alpha;
    total += alpha;
  }
  if (total === 0) return null;
  return "#" + [red, green, blue]
    .map((channel) => Math.round(channel / total).toString(16).padStart(2, "0"))
    .join("");
}
