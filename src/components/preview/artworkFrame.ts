import { isMobileViewport } from "../../lib/mobileViewport.ts";

export interface ArtworkFrameInput {
  width: number;
  height: number;
  artWidth: number;
  artHeight: number;
  fov: number;
  room: boolean;
  surface: "studio" | "shared";
  controlsVisible: boolean;
  editorOpen?: boolean;
  sheetOpen?: boolean;
}

// Measure in CSS pixels, independently of the renderer's device pixel ratio.
// The room still paints under the panels. Only the optical center moves.
export function artworkFrame({
  width, height, artWidth, artHeight, fov, room, surface, controlsVisible, editorOpen, sheetOpen,
}: ArtworkFrameInput) {
  const mobile = isMobileViewport(width);
  const studio = surface === "studio";
  const rail = studio && !mobile ? 72 : 0;
  let left = rail + 12;
  let right = 12;
  let top = mobile && studio ? 64 : 12;
  let bottom = 12;
  if (controlsVisible) {
    if (mobile) {
      top = studio ? 118 : 72;
      bottom = studio ? 80 : 120;
      if (sheetOpen) {
        top = studio ? 64 : 16;
        if (height < 540 && width >= 540) {
          right = Math.max(296, Math.min(360, width * 0.45)) + 12;
          bottom = 12;
        } else {
          bottom = height * 0.52 + 12;
        }
      } else if (!studio && width > height && height < 540) {
        left = width * 0.2 + 16;
        bottom = 12;
      }
    } else {
      if (editorOpen) left += studio ? 340 : 348;
      right = studio ? 384 : 356;
      top = studio ? 96 : 74;
      bottom = studio ? 84 : 104;
    }
  }
  const spaceWidth = Math.max(64, width - left - right);
  const spaceHeight = Math.max(64, height - top - bottom);
  const offsetX = (right - left) / 2;
  const offsetY = (bottom - top) / 2;
  const focalLength = height / (2 * Math.tan(fov * Math.PI / 360));
  // Preserve some wall for scale. Without the room, let the art fill more
  // of the opening. Allow for the raised faces between the origin and camera.
  const fill = room ? (mobile ? 0.78 : 0.69) : 0.92;
  const distance = Math.max(1.4, 0.53 + focalLength / fill * Math.max(
    artWidth / spaceWidth,
    artHeight / spaceHeight,
  ));
  const maxDistance = Math.max(
    distance * 1.1,
    1.12 * focalLength * Math.max(20, artWidth) / width,
    1.12 * focalLength * artHeight / height,
  );
  return { offsetX, offsetY, spaceWidth, spaceHeight, distance, maxDistance };
}
