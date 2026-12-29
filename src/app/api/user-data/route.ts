import { NextRequest, NextResponse } from "next/server";
import { getUserData, saveUserData } from "@/lib/userDataService";
import { getEmailSession } from "@/lib/emailIdentity";

const headers = { "Cache-Control": "private, no-store" };
const error = (message: string, status: number) =>
  NextResponse.json({ error: message }, { status, headers });

function validId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.trim() === id;
}

// New magic-link identities are bound to an HTTP-only session. Existing
// provider IDs and legacy workspaces keep their previous lookup behavior.
async function workspaceOwner(request: NextRequest, userId: string, email?: unknown) {
  if (!userId.startsWith("email-")) {
    return { email: typeof email === "string" ? email : undefined };
  }
  const session = await getEmailSession(request);
  return session?.id === userId ? session : null;
}

export async function GET(request: NextRequest) {
  try {
    const userId = request.nextUrl.searchParams.get("userId");
    if (!validId(userId)) return error("Missing user ID", 400);
    if (!await workspaceOwner(request, userId)) return error("Sign in again", 401);

    const userData = await getUserData(userId);
    if (!userData) return error("User data not found", 404);
    return NextResponse.json({ success: true, data: userData }, { headers });
  } catch (cause) {
    console.error("API error getting user data:", cause);
    return error("Failed to get user data", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!validId(body?.userId)) return error("Invalid user ID", 400);
    const { userId, storeData, email, expectedRevision } = body;
    const owner = await workspaceOwner(request, userId, email);
    if (!owner) return error("Sign in again", 401);
    if (!storeData || typeof storeData !== "object" || Array.isArray(storeData) ||
        !Number.isSafeInteger(storeData.dataSyncVersion) || storeData.dataSyncVersion < 1 ||
        (expectedRevision !== undefined &&
          (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0))) {
      return error("Invalid workspace or revision", 400);
    }
    const docId = await saveUserData(userId, storeData, owner.email, expectedRevision);
    if (docId === null) return error("A newer workspace has already been saved", 409);
    return NextResponse.json({ success: true, docId }, { headers });
  } catch (cause) {
    console.error("API error saving user data:", cause);
    return error("Failed to save user data", 500);
  }
}
