import assert from "node:assert/strict";
import test from "node:test";
import {
  averagePhotoColor,
  CENTERED,
  fitPhoto,
  movedToPan,
  photoPixelAt,
  photoRegion,
  recommendationSize,
} from "./photoPicker.ts";

const source = { width: 800, height: 400 };
const viewport = { width: 400, height: 400 };

test("a tap samples the exact underlying pixel and ignores letterboxing", () => {
  const frame = fitPhoto(source, viewport, 1, CENTERED);
  assert.equal(photoPixelAt(frame, { x: 10, y: 99.99 }), null);
  assert.deepEqual(photoPixelAt(frame, { x: 0.49, y: 100.49 }), { x: 0, y: 0 });
  assert.deepEqual(photoPixelAt(frame, { x: 399.99, y: 299.99 }), { x: 799, y: 399 });
  assert.equal(photoPixelAt(frame, { x: 10, y: 300 }), null);
});

test("dragging at zoom reaches all four image corners without exposing empty space", () => {
  for (const dx of [-1, 1]) {
    for (const dy of [-1, 1]) {
      const frame = fitPhoto(source, viewport, 3, { x: dx * 999, y: dy * 999 });
      assert.deepEqual(frame.pan, { x: dx * 400, y: dy * 100 });
      const point = { x: dx > 0 ? 0 : 399.9, y: dy > 0 ? 0 : 399.9 };
      assert.deepEqual(photoPixelAt(frame, point), { x: dx > 0 ? 0 : 799, y: dy > 0 ? 0 : 399 });
      assert.equal(photoPixelAt(frame, { x: -1, y: 150 }), null);
      assert.equal(photoPixelAt(frame, { x: 10, y: 401 }), null);
    }
  }
});

test("narrow portrait photos stay centered across zoom and viewport changes", () => {
  const portrait = { width: 100, height: 600 };
  const frame = fitPhoto(portrait, viewport, 1.5, { x: 50, y: -50 });
  assert.equal(frame.pan.x, 0);
  assert.equal(photoPixelAt(frame, { x: 149, y: 20 }), null);
  assert.deepEqual(photoPixelAt(frame, { x: 200, y: 200 }), { x: 50, y: 350 });
  assert.deepEqual(fitPhoto(portrait, viewport, 1, frame.pan).pan, CENTERED);
});

test("minor tap jitter stays a tap, larger travel is a pan even on release", () => {
  assert.equal(movedToPan({ x: 19, y: 21 }, { x: 21, y: 23 }), false);
  assert.equal(movedToPan({ x: 19, y: 21 }, { x: 22, y: 25 }), true);
  assert.equal(movedToPan(CENTERED, { x: -40, y: 1 }), true);
});

test("loupe and average windows stay clipped around the tapped pixel", () => {
  assert.deepEqual(photoRegion(source, CENTERED, 21), { x: 0, y: 0, width: 11, height: 11 });
  assert.deepEqual(photoRegion(source, { x: 799, y: 399 }, 21), { x: 789, y: 389, width: 11, height: 11 });
  assert.deepEqual(photoRegion(source, { x: 200, y: 100 }, 1), { x: 200, y: 100, width: 1, height: 1 });
  assert.deepEqual(photoRegion({ width: 1, height: 1 }, CENTERED, 21), { x: 0, y: 0, width: 1, height: 1 });
});

test("sample colors preserve original channels and weight transparency", () => {
  const sample = (...data) => averagePhotoColor(Uint8ClampedArray.from(data));
  assert.equal(sample(1, 2, 3, 255), "#010203");
  assert.equal(sample(255, 0, 0, 0), null);
  assert.equal(sample(0, 0, 255, 255, 0, 255, 0, 0), "#0000ff");
  assert.equal(sample(255, 0, 0, 255, 0, 255, 0, 128), "#aa5500");
});

test("recommendation canvas stays bounded for high-resolution and panoramic photos", () => {
  const small = { width: 240, height: 100 };
  assert.deepEqual(recommendationSize(small), small);
  for (const [width, height] of [[8064, 6048], [3024, 4032], [100000, 1], [7, 64000]]) {
    const sample = recommendationSize({ width, height });
    assert.ok(sample.width >= 1 && sample.width <= 2048);
    assert.ok(sample.height >= 1 && sample.height <= 2048);
    assert.ok(sample.width * sample.height <= 100000);
  }
});
