import { checkWallReference } from "./wallPose.ts";

// Approximate placement guides for the bundled scenes only. The reference
// spans are illustrative, never reused for a customer's photo.
export const SAMPLE_ROOMS = [
  {
    id: "sofa-wall", label: "Living room", src: "/room-photo/samples/sofa-wall.jpg",
    image: [700, 1049], widthIn: 84,
    corners: [[164, 380], [466, 426], [464, 625], [164, 633]],
  },
  {
    id: "dining", label: "Dining room", src: "/room-photo/samples/dining.jpg",
    image: [1800, 1201], widthIn: 92,
    corners: [[1264, 225], [1572, 151], [1571, 586], [1262, 585]],
  },
  {
    id: "living-2", label: "Lounge", src: "/room-photo/samples/living-2.jpg",
    image: [700, 1049], widthIn: 90,
    corners: [[96, 376], [595, 376], [595, 592], [96, 592]],
  },
  {
    id: "dining-2", label: "Dining nook", src: "/room-photo/samples/dining-2.jpg",
    image: [700, 467], widthIn: 66,
    corners: [[19, 62], [202, 114], [202, 189], [19, 179]],
  },
] as const;

export type RoomSample = typeof SAMPLE_ROOMS[number];

export function samplePlacement(sample: RoomSample, width: number, height: number) {
  const [w, h] = sample.image;
  const quad = sample.corners.map(([x, y]) => ({ x: x * width / w, y: y * height / h }));
  const { pose } = checkWallReference(quad, width, height, { widthIn: sample.widthIn });
  if (!pose) return null;
  const center = { x: pose.rectWidthIn / 2, y: pose.rectHeightIn / 2 };
  return { quad, center, widthIn: sample.widthIn };
}
