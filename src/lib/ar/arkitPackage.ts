import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

/** Repair the grain shader declarations emitted by Three r173 for AR Quick Look. */
export function finalizeUsdz(bytes: Uint8Array): Uint8Array {
  const files = unzipSync(bytes);
  const model = strFromU8(files["model.usda"]);
  // UsdPrimvarReader_float2 takes a string name. UsdTransform2d consumes
  // its float2 output. Declaring either input as a token fails ARKit validation.
  const corrected = model
    .replaceAll("token inputs:varname =", "string inputs:varname =")
    .replaceAll("token inputs:in.connect =", "float2 inputs:in.connect =");
  if (corrected === model) return bytes;
  files["model.usda"] = strToU8(corrected);

  // The layer grew. Preserve the original member order, with model.usda first,
  // and realign each stored payload to a 64-byte boundary for USDZ.
  const aligned: Zippable = {};
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const headerEnd = offset + 30 + strToU8(name).length;
    const padding = (64 - headerEnd % 64) % 64;
    // ZIP extra fields have a four-byte header, even with no payload.
    const extraLength = padding > 0 && padding < 4 ? padding + 64 : padding;
    aligned[name] = extraLength
      ? [data, { extra: { 12345: new Uint8Array(extraLength - 4) } }]
      : data;
    offset = headerEnd + extraLength + data.length;
  }
  return zipSync(aligned, { level: 0 });
}
