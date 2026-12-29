import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { artworkFrame } from "./artworkFrame.ts";

for (const surface of ["studio", "shared"]) {
  for (const room of [true, false]) {
    test(surface + " keeps the raised front of the art inside the controls (room " + room + ")", () => {
      const viewports = [[320, 568], [390, 844], [568, 320], [844, 390], [768, 1024], [1024, 768], [1280, 720], [2048, 1152]];
      for (const [width, height] of viewports) {
        const mobile = width < 1024;
        for (const expanded of [false, true]) {
          for (const [artWidth, artHeight] of [[0.5, 0.5], [12, 6], [21.2, 8], [26, 25], [10, 50], [50, 6]]) {
            const fov = 27;
            const frame = artworkFrame({
              width, height, artWidth, artHeight, fov, room, surface,
              controlsVisible: true, editorOpen: expanded && !mobile, sheetOpen: expanded && mobile,
            });
            assert.ok(frame.maxDistance > frame.distance && Number.isFinite(frame.maxDistance));
            const camera = new PerspectiveCamera(fov, width / height, 0.01, 2000);
            camera.setViewOffset(width, height, frame.offsetX, frame.offsetY, width, height);
            camera.position.z = frame.distance;
            camera.updateMatrixWorld();
            for (const a of [1, -1]) for (const b of [1, -1]) {
              const point = new Vector3(a * artWidth / 2, b * artHeight / 2, 0.5).project(camera);
              const x = (1 + point.x) * width / 2;
              const y = (1 - point.y) * height / 2;
              assert.ok(x > 0 && x < width && y > 0 && y < height);
              if (mobile && expanded) {
                if (height < 540) assert.ok(x < width - Math.min(360, Math.max(296, width * 0.45)));
                else assert.ok(y < height * 0.48);
              }
              if (!mobile) {
                assert.ok(x < width - (surface === "studio" ? 368 : 340));
                if (surface === "studio") assert.ok(x > (expanded ? 408 : 72));
                else if (expanded) assert.ok(x > 344);
              }
            }
          }
        }
      }
    });
  }
}

test("hiding controls centers an uncluttered shared preview", () => {
  const frame = artworkFrame({ width: 1366, height: 768, artWidth: 20, artHeight: 8,
    fov: 27, surface: "shared", controlsVisible: false, room: false });
  assert.equal(frame.offsetX, 0);
  assert.equal(frame.offsetY, 0);
});
