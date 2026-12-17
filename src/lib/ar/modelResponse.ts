const MIME = { glb: "model/gltf-binary", usdz: "model/vnd.usdz+zip" };
const CHUNK_SIZE = 128 * 1024;

/** Native viewers can probe the model with HEAD or a single byte range before downloading. */
export function modelResponse(
  request: Request,
  bytes: Uint8Array,
  file: string,
  format: keyof typeof MIME,
  cacheControl: string,
) {
  const headers = new Headers({
    "Content-Type": MIME[format],
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": cacheControl,
    "Accept-Ranges": "bytes",
  });
  if (format === "usdz") headers.set("Content-Disposition", `inline; filename="${file}"`);

  const size = bytes.byteLength;
  let start = 0;
  let end = size;
  const range = request.method === "GET" && !request.headers.has("if-range")
    ? /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get("range") ?? "")
    : null;
  if (range && (range[1] || range[2])) {
    // Do not let a proxy reuse a partial response as the complete file.
    headers.set("Cache-Control", "private, no-store");
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(size, Number(range[2]) + 1);
    } else {
      start = Math.max(0, size - Number(range[2]));
    }
    if (start >= end) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { headers, status: 416 });
    }
    headers.set("Content-Range", `bytes ${start}-${end - 1}/${size}`);
  }

  headers.set("Content-Length", String(end - start));
  const status = headers.has("Content-Range") ? 206 : 200;
  if (request.method === "HEAD") return new Response(null, { headers, status });

  // Stream bounded chunks so detailed models can exceed the buffered response limit.
  let offset = start;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = Math.min(end, offset + CHUNK_SIZE);
      controller.enqueue(bytes.subarray(offset, next));
      offset = next;
      if (offset === end) controller.close();
    },
  });
  return new Response(stream, { headers, status });
}
