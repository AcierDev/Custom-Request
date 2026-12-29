const RECOMMENDATION_COUNT = 10;
const GROUP_STEP = 8;
const MIN_OPAQUE_ALPHA = 128;

/** A flat strip is a palette, not a photo. Check every sampled pixel before
 * offering the original ordered palette, including any mirrored repeats.
 * Nearest-neighbor sampling may put an edge one pixel to either side. */
export function matchesSwatchStrip(
  data: Uint8ClampedArray, width: number, colors: readonly { hex: string }[],
): boolean {
  if (!colors.length || width < colors.length * 4 || data.length < 8 * width ||
      data.length % (4 * width) !== 0) return false;
  const bands = colors.map(c => Number.parseInt(c.hex.slice(1), 16));
  for (let x = 0; x < width; x++) {
    const i = x * 4;
    if (data[i + 3] !== 255) return false;
    const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    const left = Math.floor(x * bands.length / width);
    const right = Math.ceil((x + 1) * bands.length / width) - 1;
    if (rgb !== bands[left] && rgb !== bands[right]) return false;
  }
  const stride = width * 4;
  for (let i = stride; i < data.length; i++) {
    if (data[i] !== data[i - stride]) return false;
  }
  return true;
}

// The group key describes similar shades. It is never used as a swatch.
const groupKey = (data: Uint8ClampedArray, i: number) =>
  (Math.round(data[i] / GROUP_STEP) << 16) |
  (Math.round(data[i + 1] / GROUP_STEP) << 8) |
  Math.round(data[i + 2] / GROUP_STEP);

/** Rank by total area, then recommend the most common real pixel in each group. */
export function recommendPhotoColors(data: Uint8ClampedArray): string[] {
  const groups = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < MIN_OPAQUE_ALPHA) continue;
    const key = groupKey(data, i);
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }

  // Count exact colors only in the ten leading groups. Even an image of
  // pure noise has at most 8³ distinct RGB values per group.
  const leading = new Map(
    [...groups.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, RECOMMENDATION_COUNT)
      .map(([key]) => [key, new Map<number, number>()] as const),
  );
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < MIN_OPAQUE_ALPHA) continue;
    const counts = leading.get(groupKey(data, i));
    if (!counts) continue;
    const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
  }

  return [...leading.values()].map((counts) => {
    let winner = 0;
    let frequency = 0;
    // Ties retain the first occurrence, preserving equal-width swatch order.
    for (const [rgb, count] of counts) {
      if (count > frequency) {
        winner = rgb;
        frequency = count;
      }
    }
    return "#" + winner.toString(16).padStart(6, "0");
  });
}
