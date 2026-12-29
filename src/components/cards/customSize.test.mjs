import assert from "node:assert/strict";
import test from "node:test";
import { parseCustomSize, supportsCustomSize } from "./customSize.ts";

test("manual sizes preserve every supported square including large layouts", () => {
  assert.deepEqual(parseCustomSize("1 x 1", false), { w: 1, h: 1 });
  assert.deepEqual(parseCustomSize("51×50", false), { w: 51, h: 50 });
  assert.deepEqual(parseCustomSize("100 X 100", false), { w: 100, h: 100 });
  assert.deepEqual(parseCustomSize('30" x 48″', true), { w: 10, h: 16 });
  assert.deepEqual(parseCustomSize("300 x 300", true), { w: 100, h: 100 });
});

test("malformed and oversized custom entries never reach grid allocation", () => {
  for (const input of ["", "20 x", "0x10", "1.5x2", "1x101", "101x1", "9999999999x9999999999"]) {
    assert.equal(parseCustomSize(input, false), null);
  }
  assert.equal(parseCustomSize("301x12", true), null);
  for (const width of [NaN, Infinity, 1.5, -1, 101]) assert.equal(supportsCustomSize(width, 10), false);
});
