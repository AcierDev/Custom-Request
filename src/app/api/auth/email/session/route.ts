import { NextRequest, NextResponse } from "next/server";
import { appUrl } from "@/lib/appPaths";
import { endEmailSession, getEmailSession } from "@/lib/emailIdentity";

const headers = { "Cache-Control": "private, no-store" };

function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  return !origin || origin === new URL(appUrl("/", request.nextUrl.origin)).origin;
}

export async function GET(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ user: null }, { status: 403, headers });
  try {
    const user = await getEmailSession(request);
    return NextResponse.json({ user }, { status: user ? 200 : 401, headers });
  } catch {
    return NextResponse.json({ user: null }, { status: 503, headers });
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ success: false }, { status: 403, headers });
  try {
    // Cookies are shared across tabs. A stale tab must never revoke a
    // different account's newer session. Older clients omit this header.
    const expectedOwner = request.headers.get("x-everwood-user-id");
    if (expectedOwner !== null) {
      const session = await getEmailSession(request);
      if (session?.id !== expectedOwner) {
        return NextResponse.json({ success: false }, { status: session ? 409 : 401, headers });
      }
    }
    const response = NextResponse.json({ success: true }, { headers });
    await endEmailSession(request, response);
    return response;
  } catch {
    return NextResponse.json({ success: false }, { status: 503, headers });
  }
}
