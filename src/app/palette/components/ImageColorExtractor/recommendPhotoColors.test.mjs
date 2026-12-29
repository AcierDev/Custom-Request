import assert from "node:assert/strict";
import test from "node:test";
import { recommendPhotoColors } from "./recommendPhotoColors.ts";

const pixel = (hex, alpha = 255) => [
  ...hex.slice(1).match(/../g).map((channel) => Number.parseInt(channel, 16)),
  alpha,
];
const recommendations = (colors) => recommendPhotoColors(
  Uint8ClampedArray.from(colors.flatMap((hex) => pixel(hex))),
);

test("an equal-width Nevada swatch strip round-trips all ten exact source colors", () => {
  const nevada = [
    "#f6eedd", "#edd3b1", "#e2a573", "#d4743b", "#ba5d32",
    "#8d4628", "#723b24", "#573020", "#41281b", "#2b1f16",
  ];
  const strip = nevada.flatMap((color) => Array(20).fill(color));
  assert.deepEqual(recommendations([...strip, ...strip]), nevada);
});

test("similar photo shades rank together and recommend their most frequent actual shade", () => {
  assert.deepEqual(recommendations([
    "#414241", "#101010", "#101010", "#101010",
    "#434243", "#424343", "#424343",
  ]), ["#424343", "#101010"]);
});

test("near-transparent pixels cannot win either the area count or the shade vote", () => {
  assert.deepEqual(recommendPhotoColors(Uint8ClampedArray.from([
    ...pixel("#000000", 0), ...pixel("#000000", 127),
    ...pixel("#010203", 128), ...pixel("#ffffff"),
  ])), ["#010203", "#ffffff"]);
  assert.deepEqual(recommendPhotoColors(new Uint8ClampedArray(40)), []);
});

test("the recommendation count stays capped and tied shades retain source order", () => {
  const shades = Array.from({ length: 16 }, (_, i) => "#" + (i * 16).toString(16).padStart(2, "0") + "090a");
  assert.deepEqual(recommendations(shades), shades.slice(0, 10));
  assert.deepEqual(recommendations(["#2b1f16", "#2a2015"]), ["#2b1f16"]);
});
