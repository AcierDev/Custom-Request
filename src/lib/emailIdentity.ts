import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { APP_BASE_PATH, appUrl } from "./appPaths";
import { getMongoDb } from "./mongodb";

const SESSION_COOKIE = "everwood_email_session";
const SESSION_TYPE = "EMAIL_SESSION";
const SESSION_SECONDS = 30 * 24 * 60 * 60;

interface EmailIdentity {
  _id: string;
  userId: string;
  createdAt: Date;
}

interface EmailSession {
  id: string;
  type: typeof SESSION_TYPE;
  email: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
}

type EmailProfile = { id: string; email: string; name: string; provider: "email" };

export function normalizeEmailAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) return null;
  return email;
}

// Only the magic-link callback may create an identity, after consuming the
// verification token. Workspace metadata is client-written and never used here.
async function getOrCreateIdentity(email: string) {
  const db = await getMongoDb();
  const identities = db.collection<EmailIdentity>("emailIdentities");
  const result = await identities.findOneAndUpdate(
    { _id: email },
    { $setOnInsert: { userId: "email-" + randomUUID(), createdAt: new Date() } },
    { upsert: true, returnDocument: "after", includeResultMetadata: true },
  );
  if (!result.value) throw new Error("Unable to establish email identity.");
  return { userId: result.value.userId, created: !!result.lastErrorObject?.upserted };
}

function sessionKey(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

function sessionFilter(request: NextRequest) {
  const secret = request.cookies.get(SESSION_COOKIE)?.value;
  if (!secret || !/^[a-zA-Z0-9_-]{43}$/.test(secret)) return null;
  return { id: sessionKey(secret), type: SESSION_TYPE } as const;
}

function cookieOptions(request: NextRequest) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" ||
      new URL(appUrl("/", request.nextUrl.origin)).protocol === "https:",
    sameSite: "lax",
    path: APP_BASE_PATH || "/",
  } as const;
}

export async function startEmailSession(
  request: NextRequest,
  response: NextResponse,
  verifiedAddress: string,
) {
  const email = normalizeEmailAddress(verifiedAddress);
  if (!email) throw new Error("The verified email is invalid.");
  const { userId, created } = await getOrCreateIdentity(email);
  const secret = randomBytes(32).toString("base64url");
  // The existing tokens collection expires records via a TTL index. Store
  // only a digest so the session credential never leaves the browser in logs.
  const sessions = (await getMongoDb()).collection<EmailSession>("tokens");
  const previous = sessionFilter(request);
  if (previous) await sessions.deleteOne(previous);
  await sessions.insertOne({
    id: sessionKey(secret),
    type: SESSION_TYPE,
    userId,
    email,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
  });
  response.cookies.set(SESSION_COOKIE, secret, {
    ...cookieOptions(request),
    maxAge: SESSION_SECONDS,
  });
  return { created, email, name: email.split("@")[0] };
}

export async function getEmailSession(request: NextRequest): Promise<EmailProfile | null> {
  const filter = sessionFilter(request);
  if (!filter) return null;
  const sessions = (await getMongoDb()).collection<EmailSession>("tokens");
  // TTL cleanup can lag behind expiration.
  const session = await sessions.findOne({ ...filter, expiresAt: { $gt: new Date() } });
  if (!session || !session.userId.startsWith("email-")) return null;
  return {
    id: session.userId,
    email: session.email,
    name: session.email.split("@")[0],
    provider: "email",
  };
}

export async function endEmailSession(request: NextRequest, response: NextResponse) {
  const filter = sessionFilter(request);
  if (filter) {
    const sessions = (await getMongoDb()).collection<EmailSession>("tokens");
    await sessions.deleteOne(filter);
  }
  response.cookies.set(SESSION_COOKIE, "", { ...cookieOptions(request), maxAge: 0 });
}
