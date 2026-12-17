import type { ArtSnapshot } from "./artSnapshot";
import { buildExportScene } from "./buildExportScene";
import { disposeGroup } from "./webxrSession";
import { appPath } from "../appPaths";

export type ArtworkFormat = "usdz" | "glb";

async function grainImage(signal: AbortSignal) {
  const image = new Image();
  image.src = appPath("/textures/grain-atlas.png");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => image.removeAttribute("src");
  signal.addEventListener("abort", cancel, { once: true });
  try {
    // A slow or missing grain atlas must not prevent a full-color preview.
    timer = setTimeout(cancel, 6000);
    await image.decode();
    return image;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

async function exportModel(snapshot: ArtSnapshot, format: ArtworkFormat, signal: AbortSignal) {
  const grain = snapshot.showWoodGrain ? await grainImage(signal) : null;
  signal.throwIfAborted();
  const scene = buildExportScene(snapshot, grain, format === "glb" ? "glb" : "preview");
  try {
    if (format === "glb") {
      const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
      signal.throwIfAborted();
      const binary = await new GLTFExporter().parseAsync(scene, { binary: true, maxTextureSize: 1024 });
      if (!(binary instanceof ArrayBuffer)) throw new Error("Invalid artwork export");
      return new Uint8Array(binary);
    }
    const [{ USDZExporter }, { finalizeUsdz }] = await Promise.all([
      import("three/examples/jsm/exporters/USDZExporter.js"),
      import("./arkitPackage"),
    ]);
    signal.throwIfAborted();
    const bytes = await new USDZExporter().parseAsync(scene, {
      maxTextureSize: 2048,
      // Keep +Y upright. A forced plane anchor rotates this artwork face down.
      includeAnchoringProperties: false,
    });
    signal.throwIfAborted();
    return finalizeUsdz(bytes);
  } finally {
    disposeGroup(scene);
  }
}

/** Publish the exact snapshot the user saw, under a short-lived native URL. */
export async function prepareArtworkModel(snapshot: ArtSnapshot, format: ArtworkFormat, signal: AbortSignal) {
  const bytes = await exportModel(snapshot, format, signal);
  signal.throwIfAborted();

  // USDZ is a stored ZIP with large text layers. Compress the transfer to stay
  // below the serverless upload limit, without changing the file Quick Look reads.
  let body = new Blob([bytes as BlobPart]);
  const headers = new Headers({ "Content-Type": "application/octet-stream" });
  if (body.size > 1_000_000) {
    if (typeof CompressionStream !== "undefined") {
      body = await new Response(body.stream().pipeThrough(new CompressionStream("gzip"))).blob();
    } else {
      const { gzipSync } = await import("fflate");
      body = new Blob([gzipSync(bytes, { level: 1 }) as BlobPart]);
    }
    headers.set("X-Model-Compression", "gzip");
  }
  const url = appPath(`/api/ar-usdz/${crypto.randomUUID()}.${format}`);
  const res = await fetch(url, { method: "POST", headers, body, signal });
  if (!res.ok) throw new Error("AR upload failed");
  return url;
}
