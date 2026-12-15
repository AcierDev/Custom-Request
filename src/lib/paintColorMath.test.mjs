import assert from "node:assert/strict";
import test from "node:test";
import { deltaE2000, hexToLab } from "./paintMixSimulator.ts";

test("CIEDE2000 handles neutral, blue, opposite-hue and lightness differences", () => {
  // Sharma, Wu and Dalal (2005), supplemental reference pairs 1, 7, 10, 11, 17.
  // https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/dataNprograms/ciede2000testdata.txt
  const pairs = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.49, -0.001], [50, -2.49, 0.001], 7.1792],
    [[50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
  ];

  for (const [a, b, expected] of pairs) {
    assert.equal(Number(deltaE2000(a, b).toFixed(4)), expected);
    assert.equal(Number(deltaE2000(b, a).toFixed(4)), expected);
    assert.equal(deltaE2000(a, a), 0);
  }
});

test("sRGB swatches convert to D65 CIELAB across both gamma branches", () => {
  const swatches = [
    ["#000000", [0, 0, 0]],
    ["#0A0A0A", [2.742, 0, 0]],
    ["#808080", [53.585, 0, 0]],
    ["#fff", [100, 0, 0]],
    ["#FF0000", [53.241, 80.092, 67.203]],
    ["#00FF00", [87.735, -86.183, 83.179]],
    ["#0000ff", [32.297, 79.188, -107.86]],
  ];

  for (const [hex, expected] of swatches) {
    const lab = hexToLab(hex);
    // Allow minor rounding of the sRGB-to-XYZ matrix coefficients.
    expected.forEach((value, i) => {
      assert.ok(Math.abs(lab[i] - value) < 0.03, `${hex} Lab[${i}] = ${lab[i]}`);
    });
  }
  assert.deepEqual(hexToLab("#a3B"), hexToLab("#AA33BB"));
});
