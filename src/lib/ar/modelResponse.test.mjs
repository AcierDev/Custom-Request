import test from "node:test";
import assert from "node:assert/strict";
import { modelResponse } from "./modelResponse.ts";
import { usesQuickLook } from "./isIOS.ts";

const bytes = Uint8Array.from({ length: 278904 }, (_, i) => i % 251);
function get(range, method = "GET", format = "usdz") {
  const req = new Request("https://example.org/art", {
    method,
    headers: range ? { Range: range } : {},
  });
  return modelResponse(req, bytes, "art." + format, format, "private, no-store");
}

test("native model HEAD and streaming GET agree on length and type", async () => {
  for (const [fmt, mime] of [["usdz", "model/vnd.usdz+zip"], ["glb", "model/gltf-binary"]]) {
    const info = get(null, "HEAD", fmt);
    assert.equal(info.body, null);
    const file = get(null, "GET", fmt);
    for (const res of [info, file]) {
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-type"), mime);
      assert.equal(res.headers.get("content-length"), String(bytes.length));
      assert.equal(res.headers.get("accept-ranges"), "bytes");
    }
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);
  }
});

test("model probes return exact slices, ZIP suffixes and invalid range metadata", async () => {
  for (const [range, start, end] of [
    ["0-1", 0, 2], ["130000-270000", 130000, 270001],
    ["200000-", 200000, bytes.length], ["-64", bytes.length - 64, bytes.length],
    ["224466-999999", 224466, bytes.length],
  ]) {
    const res = get("bytes=" + range);
    assert.equal(res.status, 206);
    assert.equal(res.headers.get("content-range"), `bytes ${start}-${end - 1}/${bytes.length}`);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), bytes.slice(start, end));
  }
  for (const range of ["bytes=999999-", "bytes=5-3", "bytes=-0"]) {
    const res = get(range);
    assert.equal(res.status, 416);
    assert.equal(res.headers.get("content-range"), `bytes */${bytes.length}`);
  }
  assert.equal(get("bytes=0-5,8-11").status, 200);
});

test("Quick Look accepts iOS phones and desktop-mode iPads, never Android DuckDuckGo", () => {
  assert.equal(usesQuickLook("iPhone OS 18_0", 1), true);
  assert.equal(usesQuickLook("iPad", 5), true);
  assert.equal(usesQuickLook("Macintosh", 5), true);
  assert.equal(usesQuickLook("Macintosh", 0), false);
  assert.equal(usesQuickLook("Android 15; DuckDuckGo/5", 5), false);
});
