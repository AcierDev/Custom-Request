// Short-lived artwork files for Quick Look and Scene Viewer. Preserve the
// original .usdz URLs and Mongo keys for viewers already open during a deploy.
import { gunzipSync } from "node:zlib";
import { Binary, type Collection } from "mongodb";
import { getCollection } from "@/lib/mongodb";
import { modelResponse } from "@/lib/ar/modelResponse";

export const runtime = "nodejs";

const TTL_MS = 60 * 60_000;
const MAX_BYTES = 14 * 1024 * 1024; // Allow room for BSON fields below Mongo's document limit.
const MONGO_ENABLED = Boolean(process.env.MONGODB_URI);
type Params = { params: Promise<{ id: string }> };

interface ModelDocument {
  _id: string;
  data: Binary;
  createdAt: Date;
  expiresAt: Date;
}

type MemoryStore = Map<string, { data: Buffer; expiresAt: number }>;
const storage = globalThis as { __arUsdzMem?: MemoryStore };
const memory = storage.__arUsdzMem ??= new Map();

function sweep() {
  const now = Date.now();
  for (const [key, entry] of memory) if (entry.expiresAt <= now) memory.delete(key);
  while (memory.size > 50) memory.delete(memory.keys().next().value!);
}

function modelKey(id: string) {
  const match = /^([a-z0-9_-]{1,100})\.(usdz|glb)$/i.exec(id);
  if (!match) return null;
  const format = match[2].toLowerCase() === "glb" ? "glb" : "usdz";
  return { key: format === "glb" ? match[1] + ".glb" : match[1], format } as const;
}

async function collection() {
  return (await getCollection("arUsdzCache")) as unknown as Collection<ModelDocument>;
}

export async function POST(req: Request, { params }: Params) {
  const model = modelKey((await params).id);
  if (!model) return new Response("Invalid filename", { status: 400 });

  let data: Buffer = Buffer.from(await req.arrayBuffer());
  if (data.length > MAX_BYTES) return new Response("Model too large", { status: 413 });
  // Large models travel compressed on upload only. Native viewers need the
  // exact original bytes, including the USDZ archive's 64-byte alignment.
  if (req.headers.get("x-model-compression") === "gzip") {
    try {
      data = gunzipSync(data, { maxOutputLength: MAX_BYTES });
    } catch {
      return new Response("Invalid compressed model", { status: 400 });
    }
  }
  const magic = model.format === "usdz" ? 0x04034b50 : 0x46546c67;
  if (data.length < 12 || data.readUInt32LE(0) !== magic) {
    return new Response("Invalid model", { status: 400 });
  }
  const now = Date.now();
  const expiresAt = now + TTL_MS;
  if (MONGO_ENABLED) {
    try {
      const col = await collection();
      await col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      await col.insertOne({
        _id: model.key,
        data: new Binary(data),
        createdAt: new Date(now),
        expiresAt: new Date(expiresAt),
      });
    } catch (error) {
      // Never signal readiness for a model another server cannot retrieve.
      console.error("AR model storage failed", error);
      return new Response("Could not save model", { status: 503 });
    }
  } else {
    memory.set(model.key, { data, expiresAt });
    sweep();
  }
  return new Response(null, { status: 204 });
}

export async function GET(req: Request, { params }: Params) {
  const model = modelKey((await params).id);
  if (!model) return new Response("Invalid filename", { status: 400 });

  let data: Uint8Array | undefined;
  if (MONGO_ENABLED) {
    try {
      const col = await collection();
      const doc = await col.findOne({ _id: model.key, expiresAt: { $gt: new Date() } });
      data = doc?.data.value();
    } catch (error) {
      console.error("AR model read failed", error);
      return new Response("Could not load model", { status: 503 });
    }
  } else {
    sweep();
    data = memory.get(model.key)?.data;
  }
  if (!data) return new Response("Expired or missing model", { status: 404 });
  return modelResponse(req, data, "everwood-art." + model.format, model.format, "private, no-store");
}

export const HEAD = GET;
