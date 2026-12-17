import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { finalizeUsdz } from "./arkitPackage.ts";

test("corrects all Three grain shader inputs and preserves aligned, stored USDZ members", () => {
  const shader = [
    'uniform token info:id = "UsdPrimvarReader_float2"',
    'token inputs:varname = "st"',
    'uniform token info:id = "UsdTransform2d"',
    'token inputs:in.connect = </Materials/Reader.outputs:result>',
  ].join("\n");
  const source = {
    "model.usda": strToU8([shader, shader].join("\n")),
    "geometries/Geometry_1.usda": strToU8("def Mesh {}"),
    "textures/Texture_1_false.png": new Uint8Array([137, 80, 78, 71]),
  };
  const result = finalizeUsdz(zipSync(source, { level: 0 }));
  const files = unzipSync(result);
  assert.deepEqual(Object.keys(files), Object.keys(source));
  const model = strFromU8(files["model.usda"]);
  assert.equal(model.match(/string inputs:varname = "st"/g)?.length, 2);
  assert.equal(model.match(/float2 inputs:in\.connect = </g)?.length, 2);
  assert.equal(model.match(/uniform token info:id/g)?.length, 4);
  const view = new DataView(result.buffer, result.byteOffset, result.byteLength);
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    if (name !== "model.usda") assert.deepEqual(data, source[name]);
    assert.equal(view.getUint32(offset, true), 0x04034b50);
    assert.equal(view.getUint16(offset + 8, true), 0);
    offset += 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
    assert.equal(offset % 64, 0, name);
    offset += data.length;
  }
  assert.equal(finalizeUsdz(result), result);
});
