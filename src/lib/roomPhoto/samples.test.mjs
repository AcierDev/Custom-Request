import assert from "node:assert/strict";
import test from "node:test";
import { SAMPLE_ROOMS, samplePlacement } from "./samples.ts";
import { checkWallReference, wallToPixel } from "./wallPose.ts";

for (const room of SAMPLE_ROOMS) {
  test(room.label + " opens the 6 ft example on the selected surface", () => {
    const [w, h] = room.image;
    const { quad, center, widthIn } = samplePlacement(room, w, h);
    const { pose } = checkWallReference(quad, w, h, { widthIn });
    const corners = [-36, 36].flatMap(dx => [-18, 18].map(dy =>
      wallToPixel(pose, center.x + dx, center.y + dy)));
    const [left, right, top, bottom] = {
      "sofa-wall": [150, 480, 405, 653],
      "dining": [1250, 1555, 180, 555],
      "living-2": [80, 610, 366, 600],
      "dining-2": [0, 255, 22, 212],
    }[room.id];
    for (const {x, y} of corners) assert.ok(x > left && x < right && y > top && y < bottom);
  });
}
